// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestSuiteView } from './TestSuiteView';
import { useTestSuiteStore } from '../../store/useTestSuiteStore';
import i18n from '../../i18n/config';

const settingsState = {
  provider: 'ollama',
  baseUrl: 'http://localhost:11434',
  advancedConfig: {},
  concurrency: 1,
  notifyOnComplete: false,
  playSound: false,
  blindMode: false,
  suiteStopOnError: false,
};
const cloudState = { enabledModels: {}, customProviders: [], modelPricing: {} };
vi.mock('../../store/useSettingsStore', () => ({
  useSettingsStore: Object.assign(
    (sel?: (s: unknown) => unknown) => (sel ? sel(settingsState) : settingsState),
    { getState: () => settingsState }
  ),
}));
vi.mock('../../store/useCloudStore', () => ({
  useCloudStore: Object.assign(
    (sel?: (s: unknown) => unknown) => (sel ? sel(cloudState) : cloudState),
    { getState: () => cloudState }
  ),
}));

let container: HTMLDivElement;
let root: Root;

async function render() {
  await act(async () => {
    root.render(<TestSuiteView models={[]} />);
  });
}

function duplicateButtons(): HTMLButtonElement[] {
  return [...container.querySelectorAll('button[aria-label="Duplicate"]')] as HTMLButtonElement[];
}

function textareas(): HTMLTextAreaElement[] {
  return [...container.querySelectorAll('textarea')] as HTMLTextAreaElement[];
}

beforeEach(async () => {
  await i18n.changeLanguage('en');
  useTestSuiteStore.setState({ tests: ['first', 'middle', 'last'], checks: {} });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('TestSuiteView duplicate prompt', () => {
  it('inserts an identical copy directly after the source row', async () => {
    await render();
    const before = textareas();
    if (before.length !== 3) throw new Error(`expected 3 rows, got ${before.length}`);
    await act(async () => {
      duplicateButtons()[1].click();
    });
    expect(useTestSuiteStore.getState().tests).toEqual(['first', 'middle', 'middle', 'last']);
    expect(textareas().map((t) => t.value)).toEqual(['first', 'middle', 'middle', 'last']);
  });

  it('shifts per-row output checks so they stay with their prompt', async () => {
    useTestSuiteStore.setState({
      tests: ['first', 'middle', 'last'],
      checks: { 2: { type: 'contains', pattern: 'tail' } },
    });
    await render();
    await act(async () => {
      duplicateButtons()[0].click();
    });
    // Row 2 moved down to index 3; the copy at index 1 gets its source's check.
    expect(useTestSuiteStore.getState().checks).toEqual({
      3: { type: 'contains', pattern: 'tail' },
    });
    // A row that had a check gets it copied onto the duplicate too.
    useTestSuiteStore.setState({
      tests: ['first', 'middle', 'last'],
      checks: { 1: { type: 'contains', pattern: 'mid' } },
    });
    await render();
    await act(async () => {
      duplicateButtons()[1].click();
    });
    expect(useTestSuiteStore.getState().checks).toEqual({
      1: { type: 'contains', pattern: 'mid' },
      2: { type: 'contains', pattern: 'mid' },
    });
  });

  it('disables duplicate when the list is already at MAX_TESTS (10)', async () => {
    useTestSuiteStore.setState({ tests: Array.from({ length: 10 }, (_, i) => `p${i}`) });
    await render();
    expect(duplicateButtons().every((b) => b.disabled)).toBe(true);
    useTestSuiteStore.setState({ tests: ['a', 'b'], checks: {} });
    await render();
    expect(duplicateButtons().every((b) => b.disabled)).toBe(false);
  });
});
