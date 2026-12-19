// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HistorySidebar } from './HistorySidebar';
import { DbService, type HistoryRecord } from '../services/dbService';
import i18n from '../i18n/config';

const runs: HistoryRecord[] = [
  {
    id: 3,
    prompt: 'newest prompt',
    created_at: '2026-01-03 10:00:00',
    pinned: false,
    results: [{ model: 'a/model', output: 'alpha out', tps: 42, ttft: 100 }],
  },
  {
    id: 2,
    prompt: 'middle prompt',
    created_at: '2026-01-02 10:00:00',
    pinned: false,
    results: [{ model: 'a/model', output: 'middle out', tps: 30, ttft: 100 }],
  },
  {
    id: 1,
    prompt: 'oldest prompt',
    created_at: '2026-01-01 10:00:00',
    pinned: false,
    results: [{ model: 'a/model', output: 'old out', tps: 20, ttft: 100 }],
  },
];

const sortRuns = (list: HistoryRecord[]): HistoryRecord[] =>
  [...list].sort(
    (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (b.id ?? 0) - (a.id ?? 0)
  );

let pinState: Record<number, boolean> = {};
let container: HTMLDivElement;
let root: Root;

const getHistory = vi
  .spyOn(DbService, 'getHistory')
  .mockImplementation(async () =>
    sortRuns(runs.map((r) => ({ ...r, pinned: pinState[r.id as number] ?? false })))
  );
vi.spyOn(DbService, 'countHistory').mockResolvedValue(runs.length);
const setPinned = vi.spyOn(DbService, 'setPinned').mockImplementation(async (id, pinned) => {
  pinState[id] = pinned;
});

async function render() {
  await act(async () => {
    root.render(<HistorySidebar isOpen onClose={() => {}} onSelectRecord={() => {}} />);
  });
}

function cardPrompts(): string[] {
  return [...container.querySelectorAll('p[dir="auto"]')].map((p) => p.textContent ?? '');
}

function buttonIn(containerEl: ParentNode, ariaLabel: string): HTMLButtonElement {
  const found = [...containerEl.querySelectorAll('button')].find(
    (b) => b.getAttribute('aria-label') === ariaLabel
  );
  if (!found) throw new Error(`Button not found: ${ariaLabel}`);
  return found;
}

/** The card element (header row wrapper) for a given prompt. */
function cardFor(prompt: string): HTMLElement {
  const p = [...container.querySelectorAll('p[dir="auto"]')].find(
    (el) => el.textContent === prompt
  );
  if (!p) throw new Error(`Card not found: ${prompt}`);
  return p.closest('div.group') as HTMLElement;
}

beforeEach(async () => {
  pinState = {};
  await i18n.changeLanguage('en');
  getHistory.mockClear();
  setPinned.mockClear();
  vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('HistorySidebar card actions', () => {
  it('copies the single-run Markdown report for the clicked card', async () => {
    await render();
    const card = cardFor('middle prompt');
    const copyBtn = buttonIn(card, 'Copy Markdown report');
    await act(async () => {
      copyBtn.click();
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
    const text = vi.mocked(navigator.clipboard.writeText).mock.calls[0][0];
    expect(text).toContain('middle prompt');
    expect(text).toContain('a/model');
    expect(text).toContain('middle out');
    expect(text).toMatch(/TPS/);
  });

  it('pins a middle run to the top and persists the toggle', async () => {
    await render();
    expect(cardPrompts()).toEqual(['newest prompt', 'middle prompt', 'oldest prompt']);
    const card = cardFor('middle prompt');
    const pinBtn = buttonIn(card, 'Pin to top');
    await act(async () => {
      pinBtn.click();
    });
    expect(setPinned).toHaveBeenCalledWith(2, true);
    expect(pinState[2]).toBe(true);
    expect(cardPrompts()).toEqual(['middle prompt', 'newest prompt', 'oldest prompt']);
    // The pinned card exposes an unpin toggle.
    expect(buttonIn(cardFor('middle prompt'), 'Unpin').getAttribute('aria-pressed')).toBe('true');
  });

  it('unpins a pinned run and returns it to chronological order', async () => {
    pinState = { 1: true };
    await render();
    expect(cardPrompts()).toEqual(['oldest prompt', 'newest prompt', 'middle prompt']);
    await act(async () => {
      buttonIn(cardFor('oldest prompt'), 'Unpin').click();
    });
    expect(setPinned).toHaveBeenCalledWith(1, false);
    expect(cardPrompts()).toEqual(['newest prompt', 'middle prompt', 'oldest prompt']);
  });

  it('orders pinned runs first on reopen (persistence)', async () => {
    pinState = { 2: true };
    await render();
    expect(cardPrompts()).toEqual(['middle prompt', 'newest prompt', 'oldest prompt']);
  });
});
