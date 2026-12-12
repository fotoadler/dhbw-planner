import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

const mocks = vi.hoisted(() => ({
  native: true,
  prefs: new Map<string, string>(),
  secureSet: vi.fn(async () => {}),
  secureGet: vi.fn(async () => ({ value: null as string | null })),
  secureRemove: vi.fn(async () => {}),
  login: vi.fn(async (_credentials: { username: string; password: string }) => {}),
}));

vi.mock('@capacitor/core', async (importOriginal) => ({
  ...await importOriginal<typeof import('@capacitor/core')>(),
  Capacitor: {
    isNativePlatform: () => mocks.native,
  },
}));

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: mocks.prefs.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => {
      mocks.prefs.set(key, value);
    },
  },
}));

vi.mock('@dhbw/capacitor-secure-storage', () => ({
  SecureStorage: {
    get: mocks.secureGet,
    set: mocks.secureSet,
    remove: mocks.secureRemove,
  },
}));

vi.mock('../src/dualis/client', () => ({
  DualisError: class DualisError extends Error {
    constructor(message: string, readonly reason: string) { super(message); }
  },
  DualisClient: class DualisClient {
    setSite() {}
    login(credentials: { username: string; password: string }) {
      return mocks.login(credentials);
    }
    async logout() {}
    async loadDashboard() {
      return { summary: null, modules: [], semesters: [] };
    }
    async loadSemester() {
      return { name: '', modules: [] };
    }
  },
}));

import { DualisError } from '../src/dualis/client';
import { isSecureStorageAvailable, saveStoredDualisCredentials } from '../src/store/dualis';
import { CREDENTIALS_NOT_STORED_NOTICE, useDualis, type UseDualis } from '../src/ui/useDualis';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Rendert den Hook ohne Testbibliothek und gibt seinen jeweils aktuellen Wert zurück. */
async function renderDualis(allowRestore = true): Promise<() => UseDualis> {
  let latest: UseDualis | null = null;
  const Probe = () => {
    latest = useDualis('RV', undefined, allowRestore);
    return null;
  };
  const root = createRoot(document.createElement('div'));
  await act(async () => {
    root.render(createElement(Probe));
  });
  return () => {
    if (!latest) throw new Error('Hook wurde nicht gerendert.');
    return latest;
  };
}

describe('secure credential storage', () => {
  beforeEach(() => {
    mocks.native = true;
    mocks.prefs.clear();
    mocks.secureSet.mockClear();
    mocks.secureSet.mockImplementation(async () => {});
    mocks.login.mockClear();
    mocks.secureGet.mockReset();
    mocks.secureGet.mockResolvedValue({ value: null });
    mocks.secureRemove.mockClear();
  });

  it('is only offered where a keystore exists', () => {
    expect(isSecureStorageAvailable()).toBe(true);
    mocks.native = false;
    expect(isSecureStorageAvailable()).toBe(false);
  });

  it('reports a failing keystore instead of throwing', async () => {
    mocks.secureSet.mockRejectedValueOnce(new Error('keystore unavailable'));

    await expect(saveStoredDualisCredentials({ username: 'a', password: 'b', site: 'RV' })).resolves.toBe(false);
  });

  it('keeps a login successful and explains the unsaved credentials as a notice', async () => {
    mocks.secureSet.mockRejectedValueOnce(new Error('keystore unavailable'));
    const dualis = await renderDualis();

    await act(async () => {
      await dualis().login({ username: 'student', password: 'secret' }, true, true);
    });

    expect(dualis().loginState).toBe('logged-in');
    expect(dualis().notice).toBe(CREDENTIALS_NOT_STORED_NOTICE);
    expect(dualis().error).toBeNull();
    // Ohne gespeicherte Zugangsdaten darf der Wiederherstellungsversuch beim
    // nächsten Start nicht scheitern, deshalb bleibt die Einstellung aus.
    expect(dualis().prefs.rememberCredentials).toBe(false);
  });

  it('leaves no notice when the credentials are stored', async () => {
    const dualis = await renderDualis();

    await act(async () => {
      await dualis().login({ username: 'student', password: 'secret' }, true, true);
    });

    expect(dualis().notice).toBeNull();
    expect(dualis().prefs.rememberCredentials).toBe(true);
    expect(mocks.secureSet).toHaveBeenCalledOnce();
  });

  function savedLogin() {
    mocks.prefs.set('dualis.prefs.v1', JSON.stringify({ rememberCredentials: true }));
    mocks.secureGet.mockResolvedValue({ value: JSON.stringify({ username: 'student', password: 'example', site: 'RV' }) });
  }

  it('keeps the preference off when signing in without saving the password', async () => {
    const dualis = await renderDualis();
    await act(async () => dualis().login({ username: 'student', password: 'example' }, true, false));
    expect(dualis().prefs.rememberCredentials).toBe(false);
    expect(mocks.secureSet).not.toHaveBeenCalled();
    expect(mocks.secureRemove).toHaveBeenCalledOnce();
  });

  it('waits for protected access before reading any saved password', async () => {
    savedLogin();
    await renderDualis(false);
    expect(mocks.secureGet).not.toHaveBeenCalled();
    expect(mocks.login).not.toHaveBeenCalled();
  });

  it('restores a saved session on a new mount', async () => {
    savedLogin();
    const dualis = await renderDualis();
    expect(dualis().loginState).toBe('logged-in');
    expect(mocks.login).toHaveBeenCalledWith({ username: 'student', password: 'example' });
  });

  it('repairs an old preference pointing to a missing entry', async () => {
    mocks.prefs.set('dualis.prefs.v1', JSON.stringify({ rememberCredentials: true }));
    const dualis = await renderDualis();
    expect(dualis().prefs.rememberCredentials).toBe(false);
    expect(dualis().error).toContain('keine Dualis-Zugangsdaten');
    expect(mocks.login).not.toHaveBeenCalled();
  });

  it('retries a session failure without erasing the credential', async () => {
    savedLogin();
    mocks.login.mockRejectedValueOnce(new DualisError('Kein gültiger Redirect', 'login-failed'));
    const dualis = await renderDualis();
    expect(dualis().restoreState).toBe('retry');
    expect(mocks.secureRemove).not.toHaveBeenCalled();
    await act(async () => dualis().restore());
    expect(dualis().loginState).toBe('logged-in');
  });

  it('clears a credential only on an explicit rejection', async () => {
    savedLogin();
    mocks.login.mockRejectedValueOnce(new DualisError('Ungültiges Passwort', 'invalid-credentials'));
    const dualis = await renderDualis();
    expect(dualis().prefs.rememberCredentials).toBe(false);
    expect(dualis().restoreState).toBe('idle');
    expect(mocks.secureRemove).toHaveBeenCalledOnce();
  });

});
