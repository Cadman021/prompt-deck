import { beforeEach, describe, expect, it, vi } from 'vitest';

// Minimal in-memory stand-in for the Tauri SQLite plugin: records executed
// statements and answers the few SELECTs DbService.init()/getHistory() run.
const executed: string[] = [];
const select = vi.fn(async (sql: string) => {
  if (/PRAGMA user_version/.test(sql)) return [{ user_version: 6 }];
  if (/COUNT\(\*\)/.test(sql)) return [{ n: 0 }];
  if (/benchmark_runs/.test(sql)) {
    return [
      {
        id: 4,
        prompt: 'p',
        created_at: '2026-01-04',
        winner_model: null,
        run_config: null,
        pinned: 1,
      },
    ];
  }
  return [];
});
const execute = vi.fn(async (sql: string) => {
  executed.push(sql);
  return { rowsAffected: 1, lastInsertId: 1 };
});

vi.mock('@tauri-apps/plugin-sql', () => ({
  // Each load gives a fresh connection, so init() runs again per test.
  default: { load: vi.fn(async () => ({ select, execute })) },
}));

import { DbService } from './dbService';

beforeEach(async () => {
  // Drop the cached connection so init() resolves it again.
  DbService['db'] = null;
  executed.length = 0;
  select.mockClear();
  execute.mockClear();
  select.mockImplementation(async (sql: string) => {
    if (/PRAGMA user_version/.test(sql)) return [{ user_version: 6 }];
    if (/COUNT\(\*\)/.test(sql)) return [{ n: 0 }];
    if (/benchmark_runs/.test(sql)) {
      return [
        {
          id: 4,
          prompt: 'p',
          created_at: '2026-01-04',
          winner_model: null,
          run_config: null,
          pinned: 1,
        },
      ];
    }
    return [];
  });
});

describe('DbService pin support', () => {
  it('creates the pinned column on fresh installs', async () => {
    await DbService.init();
    expect(
      executed.some((sql) =>
        /CREATE TABLE IF NOT EXISTS benchmark_runs[\s\S]*pinned INTEGER DEFAULT 0/.test(sql)
      )
    ).toBe(true);
  });

  it('has a migration adding pinned to pre-existing databases', async () => {
    select.mockImplementation(async (sql: string) => {
      if (/PRAGMA user_version/.test(sql)) return [{ user_version: 0 }]; // pre-v1 DB
      if (/COUNT\(\*\)/.test(sql)) return [{ n: 0 }];
      if (/benchmark_runs/.test(sql)) {
        return [
          {
            id: 4,
            prompt: 'p',
            created_at: '2026-01-04',
            winner_model: null,
            run_config: null,
            pinned: 1,
          },
        ];
      }
      return [];
    });
    await DbService.init();
    expect(executed).toContain('ALTER TABLE benchmark_runs ADD COLUMN pinned INTEGER DEFAULT 0');
    expect(executed).toContain('PRAGMA user_version = 6');
  });

  it('orders history by pinned DESC, id DESC and exposes the flag', async () => {
    const rows = await DbService.getHistory();
    const historyQuery = select.mock.calls
      .map((c) => c[0] as string)
      .find((sql) => /SELECT id, prompt/.test(sql));
    expect(historyQuery).toMatch(/ORDER BY pinned DESC, id DESC/);
    expect(rows[0].pinned).toBe(true);
  });

  it('setPinned updates the pinned column', async () => {
    await DbService.setPinned(4, true);
    expect(execute).toHaveBeenCalledWith(
      'UPDATE benchmark_runs SET pinned = ? WHERE id = ?',
      [1, 4]
    );
    await DbService.setPinned(4, false);
    expect(execute).toHaveBeenLastCalledWith(
      'UPDATE benchmark_runs SET pinned = ? WHERE id = ?',
      [0, 4]
    );
  });
});
