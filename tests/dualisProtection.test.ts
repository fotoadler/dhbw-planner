import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDualisProtection } from '../src/ui/useDualisProtection';

const mock = vi.hoisted(() => ({
  authenticate: vi.fn<() => Promise<{ authenticated: boolean }>>(),
  get: vi.fn<() => Promise<{ value: string | null }>>(),
  listeners: new Map<string, () => void>(),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true } }));
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: mock.get, set: vi.fn() } }));
vi.mock('@dhbw/capacitor-secure-storage', () => ({ SecureStorage: { authenticateDevice: mock.authenticate } }));
vi.mock('@capacitor/app', () => ({ App: {
  addListener: async (event: string, listener: () => void) => {
    mock.listeners.set(event, listener);
    return { remove: async () => { mock.listeners.delete(event); } };
  },
} }));

let root: Root;
let result: ReturnType<typeof useDualisProtection>;

function Harness({ active }: { active: boolean }) {
  result = useDualisProtection(active);
  return null;
}

async function show(active: boolean) {
  await act(async () => root.render(createElement(Harness, { active })));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  mock.get.mockReset().mockResolvedValue({ value: 'true' });
  mock.authenticate.mockReset().mockResolvedValue({ authenticated: true });
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Dualis-Geräteschutz', () => {
  it('startet beim Öffnen einmal automatisch und bietet nach Abbruch eine Wiederholung an', async () => {
    mock.authenticate.mockResolvedValueOnce({ authenticated: false });
    await show(false);
    expect(mock.authenticate).not.toHaveBeenCalled();
    await show(true);
    expect(mock.authenticate).toHaveBeenCalledTimes(1);
    expect(result.locked).toBe(true);
    expect(result.retryRequired).toBe(true);
    await act(async () => { await result.authenticate(); });
    expect(result.locked).toBe(false);
    expect(result.retryRequired).toBe(false);
  });

  it('hält Dualis bei kurzem Tabwechsel entsperrt und startet nach einer Minute erneut', async () => {
    await show(true);
    await show(false);
    expect(result.locked).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(59_999); });
    await show(true);
    expect(mock.authenticate).toHaveBeenCalledTimes(1);
    expect(result.locked).toBe(false);
    await show(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    await show(true);
    expect(mock.authenticate).toHaveBeenCalledTimes(2);
    expect(result.locked).toBe(false);
  });

  it('sperrt bei App-Wechsel sofort und wartet mit der Geräteprüfung bis zur Rückkehr', async () => {
    await show(true);
    await act(async () => mock.listeners.get('pause')?.());
    expect(result.locked).toBe(true);
    expect(mock.authenticate).toHaveBeenCalledTimes(1);
    await act(async () => mock.listeners.get('resume')?.());
    expect(result.locked).toBe(false);
    expect(mock.authenticate).toHaveBeenCalledTimes(2);
  });
});
