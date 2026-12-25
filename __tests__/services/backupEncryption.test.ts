import { NativeModules } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { createAccount, type CreateAccountInput } from '../../src/db/accounts';
import { exportData, importData, type BackupFile } from '../../src/db/backup';
import { createTransaction } from '../../src/db/operations';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import {
  decryptBackup,
  encryptBackup,
  ENCRYPTED_BACKUP_VERSION,
  isEncryptedBackup,
  PBKDF2_ITERATIONS,
  validatePassphrase,
} from '../../src/services/backupEncryption';
import type Account from '../../src/db/models/Account';

// D-09: pruebas con BD sintéticas en memoria (Loki); nunca tocan datos reales.
jest.setTimeout(90000);
beforeAll(() => {
  NativeModules.RNGetRandomValues = {
    getRandomBase64: (length: number) => jest.requireActual('node:crypto').randomBytes(length).toString('base64'),
  };
});

const PASS = 'frase de prueba segura';
const NATIVE_TEST_KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

afterEach(() => {
  NativeModules.BackupCrypto = undefined;
});

async function seedSecondDatabase(): Promise<Database> {
  const db = createTestDatabase();
  await seedDatabase(db);
  await createAccount(db, {
    name: 'Caja Ñoño €',
    icon: '💵',
    initialBalanceCents: 12345,
  } as CreateAccountInput);
  const accounts = await db.get<Account>('accounts').query().fetch();
  const caja = accounts.find(a => a.name === 'Caja Ñoño €');
  if (!caja) { throw new Error('account not seeded'); }
  await createTransaction(db, {
    accountId: caja.id,
    categoryId: 'cat_food',
    kind: 'expense',
    amountCents: 2500,
  });
  return db;
}

const rowCounts = async (db: Database) => {
  const accounts = await db.get('accounts').query().fetch();
  const transactions = await db.get('transactions').query().fetch();
  return { accounts: accounts.length, transactions: transactions.length };
};

describe('backupEncryption (D-09)', () => {
  it('roundtrip: exportar de una BD, cifrar, descifrar e importar en una segunda BD', async () => {
    const source = await seedSecondDatabase();
    const plain = await exportData(source);
    const envelope = await encryptBackup(plain, PASS);
    expect(isEncryptedBackup(envelope)).toBe(true);
    expect(envelope).not.toContain('Caja Ñoño'); // el contenido no viaja en claro

    // Segunda BD sintética vacía: la copia restaurada debe reproducirla.
    const target = createTestDatabase();
    const decrypted = await decryptBackup(envelope, PASS);
    const counts = await importData(target, decrypted);
    const sourceDump = JSON.parse(plain) as BackupFile;
    expect(counts.transactions).toBe(sourceDump.transactions.length);
    expect(counts.accounts).toBe(sourceDump.accounts.length);

    const targetPlain = await exportData(target);
    const targetDump = JSON.parse(targetPlain) as BackupFile;
    expect(targetDump.transactions.length).toBe(sourceDump.transactions.length);
    expect((targetDump.accounts as { name: string }[]).some(a => a.name === 'Caja Ñoño €')).toBe(true); // UTF-8 (Hermes-safe) intacto

    // Merge en una BD con datos previos: los ids existentes no se duplican.
    const merged = await seedSecondDatabase();
    await importData(merged, decrypted);
    const mergedDump = JSON.parse(await exportData(merged)) as BackupFile;
    expect(mergedDump.accounts.length).toBe(sourceDump.accounts.length + 1); // +1 cuenta sembrada nueva
  });

  it('frase incorrecta: falla la autenticación y la BD destino no se toca', async () => {
    const source = await seedSecondDatabase();
    const envelope = await encryptBackup(await exportData(source), PASS);

    const target = createTestDatabase();
    await seedDatabase(target);
    const before = await rowCounts(target);

    await expect(decryptBackup(envelope, 'otra frase equivocada')).rejects.toThrow(/wrong passphrase/i);
    // Sin descifrado exitoso no se llama a importData (nunca mutar antes de autenticar).
    expect(await rowCounts(target)).toEqual(before);
  });

  it('sobre corrupto: falla y el importador legado sigue aceptando JSON plano', async () => {
    const source = await seedSecondDatabase();
    const envelope = await encryptBackup(await exportData(source), PASS);
    const raw = JSON.parse(envelope) as { data: string; version: number };

    // Alterar el ciphertext rompe el tag GCM.
    const tamperedData = raw.data.slice(0, -4) + 'AAAA';
    await expect(
      decryptBackup(JSON.stringify({ ...raw, data: tamperedData }), PASS),
    ).rejects.toThrow(/wrong passphrase|corrupted/i);

    // Sobre con versión desconocida: rechazado sin intentar descifrar.
    await expect(
      decryptBackup(JSON.stringify({ ...raw, version: ENCRYPTED_BACKUP_VERSION + 1 }), PASS),
    ).rejects.toThrow(/unsupported/i);

    // Legado: JSON plano v2 sin kind/encrypt sigue importando igual.
    const legacy = await exportData(source);
    expect(isEncryptedBackup(legacy)).toBe(false);
    const target = createTestDatabase();
    await seedDatabase(target);
    const counts = await importData(target, legacy);
    expect(counts.transactions).toBeGreaterThan(0);
  });

  it('parámetros validados: frase débil rechazada, KDF fijo, sal/IV únicos por exportación', async () => {
    expect(() => validatePassphrase('corta')).toThrow(/weak/i);

    const source = await seedSecondDatabase();
    const plain = await exportData(source);
    const first = JSON.parse(await encryptBackup(plain, PASS)) as Record<string, unknown>;
    const second = JSON.parse(await encryptBackup(plain, PASS)) as Record<string, unknown>;
    expect(first.salt).not.toBe(second.salt); // CSPRNG nativo, nunca Math.random
    expect(first.iv).not.toBe(second.iv);
    expect(first.iterations).toBe(PBKDF2_ITERATIONS);
    expect(first.kdf).toBe('PBKDF2-HMAC-SHA256');
    expect(first.cipher).toBe('AES-256-GCM');
    // Misma frase y contenido con sal/IV distintos produce ciphertexts distintos.
    expect(first.data).not.toBe(second.data);
  });

  it('usa la derivación nativa con los parámetros del sobre y descifra con la clave obtenida', async () => {
    const deriveKey = jest.fn().mockResolvedValue(NATIVE_TEST_KEY);
    NativeModules.BackupCrypto = { deriveKey };
    const plain = '{"backup":"native"}';

    const encrypted = await encryptBackup(plain, PASS);
    const envelope = JSON.parse(encrypted) as { salt: string };
    expect(deriveKey).toHaveBeenNthCalledWith(1, PASS, envelope.salt, 600_000);
    await expect(decryptBackup(encrypted, PASS)).resolves.toBe(plain);
    expect(deriveKey).toHaveBeenNthCalledWith(2, PASS, envelope.salt, 600_000);
  });

  it('usa el fallback JS cuando el módulo nativo rechaza como unsupported', async () => {
    const deriveKey = jest.fn().mockRejectedValue(Object.assign(new Error('unsupported'), { code: 'unsupported' }));
    NativeModules.BackupCrypto = { deriveKey };
    const plain = '{"backup":"fallback"}';

    const encrypted = await encryptBackup(plain, PASS);
    await expect(decryptBackup(encrypted, PASS)).resolves.toBe(plain);
    expect(deriveKey).toHaveBeenCalledTimes(2);
  });

  it('propaga los errores nativos distintos de unsupported', async () => {
    const failure = Object.assign(new Error('native failure'), { code: 'derive_key_failed' });
    NativeModules.BackupCrypto = { deriveKey: jest.fn().mockRejectedValue(failure) };

    await expect(encryptBackup('plain', PASS)).rejects.toBe(failure);
  });
});
