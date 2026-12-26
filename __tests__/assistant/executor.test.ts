import { createAssistantExecutor } from '../../src/assistant/executor';

describe('assistant executor', () => {
  it('dispatches only validated navigation and report actions', async () => {
    const navigate = jest.fn();
    const openReport = jest.fn(() => true);
    const readRecentMovements = jest.fn(async () => []);
    const executor = createAssistantExecutor({ navigate, openReport, readRecentMovements });

    await expect(executor.execute({ version: 1, type: 'navigate', destination: 'analysis' })).resolves.toEqual({ ok: true, kind: 'navigated' });
    await expect(executor.execute({ version: 1, type: 'open_report' })).resolves.toEqual({ ok: true, kind: 'report_opened' });
    await expect(executor.execute({ version: 1, type: 'navigate', destination: 'settings' })).resolves.toEqual({ ok: false, reason: 'invalid_action' });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(openReport).toHaveBeenCalledTimes(1);
    expect(readRecentMovements).not.toHaveBeenCalled();
  });

  it('bounds returned movement results to the validated limit', async () => {
    const executor = createAssistantExecutor({ navigate: jest.fn(), openReport: jest.fn(), readRecentMovements: async () => [1, 2, 3] });
    await expect(executor.execute({ version: 1, type: 'list_recent_movements', limit: 2 })).resolves.toEqual({ ok: true, kind: 'movements', movements: [1, 2] });
  });

  it('returns unavailable when report callback cannot open an empty report', async () => {
    const executor = createAssistantExecutor({ navigate: jest.fn(), openReport: () => false, readRecentMovements: async () => [] });
    await expect(executor.execute({ version: 1, type: 'open_report' })).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });

  it('discards a read invalidated by close or scope change', async () => {
    let finish!: (items: readonly string[]) => void;
    const executor = createAssistantExecutor({
      navigate: jest.fn(), openReport: jest.fn(),
      readRecentMovements: () => new Promise<readonly string[]>(resolve => { finish = resolve; }),
    });
    const pending = executor.execute({ version: 1, type: 'list_recent_movements', limit: 5 });
    executor.invalidate();
    finish(['private movement']);
    await expect(pending).resolves.toEqual({ ok: false, reason: 'stale' });
  });
});
