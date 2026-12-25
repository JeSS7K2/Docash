import type { Database } from '@nozbe/watermelondb';
import { jest } from '@jest/globals';
import { getAccountBalance } from '../../src/db/queries';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import { createTransfer, deleteTransfer, updateTransfer } from '../../src/db/transfers';
import { deleteTransaction } from '../../src/db/operations';
import type Account from '../../src/db/models/Account';
import type Transaction from '../../src/db/models/Transaction';

let db: Database;

async function seedSecondAccount(): Promise<void> {
  const now = Date.now();
  await db.write(() =>
    db.get<Account>('accounts').create(a => {
      (a as unknown as { _raw: { id: string } })._raw.id = 'acc_bank';
      a.name = 'Bank';
      a.icon = '🏦';
      a.currency = 'USD';
      a.initialBalance = 0;
      a.isArchived = false;
      a.sortOrder = 1;
      a.createdAt = now;
      a.updatedAt = now;
    }),
  );
}

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
  await seedSecondAccount();
});

const countTx = () => db.get<Transaction>('transactions').query().fetchCount();

describe('createTransfer (motor oculto, sin UI)', () => {
  it('creates two linked legs plus record, atomically', async () => {
    const res = await createTransfer(db, {
      fromAccountId: 'acc_cash',
      toAccountId: 'acc_bank',
      amountCents: 5000,
    });

    expect(res.groupId).toBeTruthy();
    expect(res.fromTxId).toBeTruthy();
    expect(res.toTxId).toBeTruthy();
    expect(res.fromTxId).not.toBe(res.toTxId);
    const legs = (await db
      .get<Transaction>('transactions')
      .query()
      .fetch()) as Transaction[];
    expect(legs).toHaveLength(2);
    expect(legs.map(l => l.transferGroupId)).toEqual([res.groupId, res.groupId]);

    const from = legs.find(l => l.id === res.fromTxId)!;
    const to = legs.find(l => l.id === res.toTxId)!;
    expect(from.amountSigned).toBe(-5000);
    expect(to.amountSigned).toBe(5000);

    const records = await db.get('transfers').query().fetch();
    expect(records).toHaveLength(1);
    expect(records[0].id).toBe(res.groupId);

    const cash = (await db.get<Account>('accounts').find('acc_cash')) as Account;
    const bank = (await db.get<Account>('accounts').find('acc_bank')) as Account;
    await expect(getAccountBalance(db, cash)).resolves.toBe(-5000);
    await expect(getAccountBalance(db, bank)).resolves.toBe(5000);
  });

  it('charges the fee to the source account', async () => {
    await createTransfer(db, {
      fromAccountId: 'acc_cash',
      toAccountId: 'acc_bank',
      amountCents: 5000,
      feeCents: 100,
    });
    const cash = (await db.get<Account>('accounts').find('acc_cash')) as Account;
    const bank = (await db.get<Account>('accounts').find('acc_bank')) as Account;
    await expect(getAccountBalance(db, cash)).resolves.toBe(-5100);
    await expect(getAccountBalance(db, bank)).resolves.toBe(5000);
  });

  it('rejects same-account transfer without writing anything', async () => {
    const before = await countTx();
    await expect(
      createTransfer(db, {
        fromAccountId: 'acc_cash',
        toAccountId: 'acc_cash',
        amountCents: 100,
      }),
    ).rejects.toThrow(/same account/);
    await expect(countTx()).resolves.toBe(before);
  });

  it('rejects unknown accounts without writing anything', async () => {
    const before = await countTx();
    await expect(
      createTransfer(db, {
        fromAccountId: 'acc_cash',
        toAccountId: 'ghost',
        amountCents: 100,
      }),
    ).rejects.toThrow();
    await expect(countTx()).resolves.toBe(before);
  });

  it('retries with the same key without creating another pair', async () => {
    const input = { fromAccountId: 'acc_cash', toAccountId: 'acc_bank', amountCents: 2300, idempotencyKey: 'stable-transfer-key' };
    const first = await createTransfer(db, input);
    const retry = await createTransfer(db, input);
    expect(retry).toEqual(first);
    expect(await countTx()).toBe(2);
    expect(await db.get('transfers').query().fetchCount()).toBe(1);
    await expect(createTransfer(db, { ...input, amountCents: 2400 })).rejects.toThrow(/different transfer/);
  });

  it('edits both legs and fee in one transfer while preserving balance symmetry', async () => {
    const transfer = await createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: 'acc_bank', amountCents: 5000, feeCents: 100 });
    const date = new Date(2025, 4, 8, 12).getTime();
    await updateTransfer(db, transfer.groupId, { amountCents: 7000, feeCents: 250, note: ' corrected ', occurredOn: date });
    const legs = await db.get<Transaction>('transactions').query().fetch();
    expect(legs.map(tx => tx.amountSigned).sort((a, b) => a - b)).toEqual([-7250, 7000]);
    expect(legs.every(tx => tx.note === 'corrected' && tx.occurredOn === date)).toBe(true);
    const [record] = await db.get('transfers').query().fetch() as unknown as Array<{ amountCents: number; feeCents: number }>;
    expect(record.amountCents).toBe(7000);
    expect(record.feeCents).toBe(250);
  });

  it('restores cached models after a failed paired batch', async () => {
    const transfer = await createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: 'acc_bank', amountCents: 5000, feeCents: 50 });
    // El fallo se inyecta en el ADAPTER (como en accounts.lifecycle): espiar
    // db.batch saltaría el registro de estado preparado de Watermelon y el
    // diagnóstico de dev abortaría el proceso en el siguiente tick.
    const originalBatch = jest.spyOn(db.adapter, 'batch').mockRejectedValueOnce(new Error('disk full'));
    await expect(updateTransfer(db, transfer.groupId, { amountCents: 8000, feeCents: 100, occurredOn: Date.now() })).rejects.toThrow('disk full');
    originalBatch.mockRestore();
    const fromBeforeDelete = await db.get<Transaction>('transactions').find(transfer.fromTxId);
    const toBeforeDelete = await db.get<Transaction>('transactions').find(transfer.toTxId);
    expect(fromBeforeDelete.amountSigned).toBe(-5050);
    expect(toBeforeDelete.amountSigned).toBe(5000);

    const failingDelete = jest.spyOn(db.adapter, 'batch').mockRejectedValueOnce(new Error('disk full'));
    await expect(deleteTransfer(db, transfer.groupId)).rejects.toThrow('disk full');
    failingDelete.mockRestore();
    expect((await db.get<Transaction>('transactions').find(transfer.fromTxId)).amountSigned).toBe(-5050);
    expect(await db.get('transfers').query().fetchCount()).toBe(1);
  });

  it('rejects incompatible currencies before writing', async () => {
    await db.write(async () => {
      const account = await db.get<Account>('accounts').find('acc_bank');
      await account.update(row => { row.currency = 'EUR'; });
    });
    await expect(createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: 'acc_bank', amountCents: 100 })).rejects.toThrow(/currency/);
    expect(await countTx()).toBe(0);
  });
});

describe('FX transfers (P2-04 · D-06)', () => {
  const rawOf = (model: unknown): Record<string, unknown> => (model as { _raw: Record<string, unknown> })._raw;
  async function makeEurAccount(): Promise<Account> {
    return db.write(() =>
      db.get<Account>('accounts').create(a => {
        a.name = 'Euro';
        a.icon = '💶';
        a.currency = 'EUR';
        a.currencyScale = 2;
        a.initialBalance = 0;
        a.isArchived = false;
        a.sortOrder = 2;
        a.createdAt = Date.now();
        a.updatedAt = Date.now();
      }),
    );
  }

  const FX = { rateNum: 23, rateDen: 25, rateAt: 1766534400000, rateMethod: 'manual' as const };

  it('creates both legs with the exact D-03 converted amount and frozen rate', async () => {
    const eur = await makeEurAccount();
    const res = await createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: eur.id, amountCents: 1000, feeCents: 25, fx: FX });
    const legs = await db.get<Transaction>('transactions').query().fetch();
    const from = legs.find(l => l.id === res.fromTxId)!;
    const to = legs.find(l => l.id === res.toTxId)!;
    // Origen: 1000 − 25 fee en USD; destino: 1000 × 23/25 = 920 en EUR.
    expect(from.amountSigned).toBe(-1025);
    expect(from.currencyCode).toBe('USD');
    expect(to.amountSigned).toBe(920);
    expect(to.currencyCode).toBe('EUR');
    expect(to.currencyScale).toBe(2);
    const [record] = await db.get('transfers').query().fetch() as unknown as Array<Record<string, unknown>>;
    expect(rawOf(record)).toMatchObject({
      amount_cents: 1000, fee_cents: 25,
      from_currency_code: 'USD', to_currency_code: 'EUR',
      rate_num: 23, rate_den: 25, rate_method: 'manual',
    });
  });

  it('rejects FX without a rate, a rate on same-currency, and bad rates, atomically', async () => {
    const eur = await makeEurAccount();
    await expect(createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: eur.id, amountCents: 100 }))
      .rejects.toThrow(/require a confirmed FX rate/);
    await expect(createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: 'acc_bank', amountCents: 100, fx: FX }))
      .rejects.toThrow(/same-currency transfer does not need an FX rate/);
    await expect(createTransfer(db, {
      fromAccountId: 'acc_cash', toAccountId: eur.id, amountCents: 100,
      fx: { ...FX, rateNum: 0 },
    })).rejects.toThrow(/Invalid rate fraction/);
    expect(await countTx()).toBe(0);
    expect(await db.get('transfers').query().fetchCount()).toBe(0);
  });

  it('is idempotent per key and rejects a different frozen snapshot', async () => {
    const eur = await makeEurAccount();
    const input = { fromAccountId: 'acc_cash', toAccountId: eur.id, amountCents: 1000, idempotencyKey: 'fx-key' };
    const first = await createTransfer(db, { ...input, fx: FX });
    const retry = await createTransfer(db, { ...input, fx: FX });
    expect(retry).toEqual(first);
    expect(await countTx()).toBe(2);
    await expect(createTransfer(db, { ...input, fx: { ...FX, rateNum: 1, rateDen: 1 } }))
      .rejects.toThrow(/different transfer/);
  });

  it('requires confirmation to change money between currencies and audits in the same batch', async () => {
    const eur = await makeEurAccount();
    const transfer = await createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: eur.id, amountCents: 1000, fx: FX });
    // Solo nota/fecha: sin confirmación ni auditoría, importes intactos.
    await updateTransfer(db, transfer.groupId, { amountCents: 1000, feeCents: 0, note: 'same', occurredOn: Date.now() });
    const [recordSame] = await db.get('transfers').query().fetch() as unknown as Array<Record<string, unknown>>;
    expect(rawOf(recordSame).amount_cents).toBe(1000);
    expect(await db.get('transfer_fx_edits').query().fetchCount()).toBe(0);

    // Cambio monetario sin confirmación: rechazado y sin efectos.
    await expect(updateTransfer(db, transfer.groupId, { amountCents: 2000, feeCents: 0, note: '', occurredOn: Date.now() }))
      .rejects.toThrow(/Confirm monetary change/);
    const legs = await db.get<Transaction>('transactions').query().fetch();
    expect(legs.map(l => l.amountSigned).sort((a, b) => a - b)).toEqual([-1000, 920]);

    await updateTransfer(db, transfer.groupId, {
      amountCents: 2000, feeCents: 50, note: '', occurredOn: Date.now(),
      fx: FX,
      confirmMonetaryChange: true,
    });
    const legsAfter = await db.get<Transaction>('transactions').query().fetch();
    // 2000 × 23/25 = 1840; comisión 50 en origen.
    expect(legsAfter.map(l => l.amountSigned).sort((a, b) => a - b)).toEqual([-2050, 1840]);
    const [record] = await db.get('transfers').query().fetch() as unknown as Array<Record<string, unknown>>;
    expect(rawOf(record)).toMatchObject({ amount_cents: 2000, fee_cents: 50 });
    const audits = await db.get('transfer_fx_edits').query().fetch();
    expect(audits).toHaveLength(1);
    expect(audits[0]._raw).toMatchObject({
      transfer_id: transfer.groupId,
      before_amount_cents: 1000,
      after_amount_cents: 2000,
      before_to_amount_cents: 920,
      after_to_amount_cents: 1840,
      before_fee_cents: 0,
      after_fee_cents: 50,
      rate_num: 23,
    });
  });

  it('marks transfer audits on delete and keeps balances reverted', async () => {
    const eur = await makeEurAccount();
    const transfer = await createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: eur.id, amountCents: 1000, fx: FX });
    await updateTransfer(db, transfer.groupId, { amountCents: 2000, feeCents: 0, note: '', occurredOn: Date.now(), fx: FX, confirmMonetaryChange: true });
    await deleteTransfer(db, transfer.groupId);
    const audits = await db.get('transfer_fx_edits').query().fetch() as unknown as Array<{ transferDeletedAt?: number }>;
    expect(audits).toHaveLength(1);
    expect(typeof audits[0].transferDeletedAt).toBe('number');
    const cash = await db.get<Account>('accounts').find('acc_cash');
    await expect(getAccountBalance(db, cash)).resolves.toBe(0);
    await expect(getAccountBalance(db, eur)).resolves.toBe(0);
  });
});

describe('deleteTransfer (reversión)', () => {
  it('removes both legs and the pairing record, reverting balances', async () => {
    const res = await createTransfer(db, {
      fromAccountId: 'acc_cash',
      toAccountId: 'acc_bank',
      amountCents: 5000,
      feeCents: 100,
    });

    await deleteTransfer(db, res.groupId);

    await expect(countTx()).resolves.toBe(0);
    await expect(db.get('transfers').query().fetchCount()).resolves.toBe(0);

    const cash = (await db.get<Account>('accounts').find('acc_cash')) as Account;
    const bank = (await db.get<Account>('accounts').find('acc_bank')) as Account;
    await expect(getAccountBalance(db, cash)).resolves.toBe(0);
    await expect(getAccountBalance(db, bank)).resolves.toBe(0);
  });

  it('refuses to delete an isolated transfer leg through generic transaction deletion', async () => {
    const transfer = await createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: 'acc_bank', amountCents: 500 });
    await expect(deleteTransaction(db, transfer.fromTxId)).rejects.toThrow(/paired transfer/);
    expect(await countTx()).toBe(2);
    expect(transfer.groupId).toBeTruthy();
  });

  it('treats a retry after a complete delete as success', async () => {
    const transfer = await createTransfer(db, { fromAccountId: 'acc_cash', toAccountId: 'acc_bank', amountCents: 500 });
    await deleteTransfer(db, transfer.groupId);
    await expect(deleteTransfer(db, transfer.groupId)).resolves.toBeUndefined();
    expect(await countTx()).toBe(0);
    expect(await db.get('transfers').query().fetchCount()).toBe(0);
  });
});
