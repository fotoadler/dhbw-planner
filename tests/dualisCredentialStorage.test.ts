import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

const mocks = vi.hoisted(() => ({
  native: true,
  semesterNames: vi.fn(async () => ['WS']),
  dashboard: vi.fn(async () => ({ summary: null, modules: [], semesters: [] })),
  prefs: new Map<string, string>(),
  secureSet: vi.fn(async (_entry: { key: string; value: string }) => {}),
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
    loadDashboard = mocks.dashboard;
    loadSemesterNames = mocks.semesterNames;
    async loadSemester() {
      return { name: '', modules: [] };
    }
  },
}));

import { readGrades, storeGrades } from '../src/store/dualisGrades';
import { DualisView } from '../src/ui/DualisView';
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
  afterEach(() => { vi.useRealTimers(); });
  beforeEach(() => {
    mocks.native = true;
    mocks.dashboard.mockClear();
    mocks.semesterNames.mockClear();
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
    expect(mocks.secureSet).toHaveBeenCalledWith(expect.objectContaining({ key: 'dualis.credentials.v1' }));
  });

  function savedLogin() {
    mocks.prefs.set('dualis.prefs.v1', JSON.stringify({ rememberCredentials: true }));
    mocks.secureGet.mockResolvedValue({ value: JSON.stringify({ username: 'student', password: 'example', site: 'RV' }) });
  }

  it('isolates saved grades by account and omits session links', async () => {
    await storeGrades('account1', { modules: [{ id: 'A', name: 'Mathe', grade: '1,3', credits: '5',
      passed: true, detailsUrl: 'session-token' }], summary: null, semesters: [] });
    const { value } = mocks.secureSet.mock.calls[0][0];
    expect(value).not.toContain('session-token');
    mocks.secureGet.mockResolvedValue({ value });
    expect(await readGrades('account2')).toBeNull();
    expect((await readGrades('account1'))?.dashboard.modules[0].name).toBe('Mathe');
  });

  it('keeps the previous results if both background logins time out', async () => {
    vi.useFakeTimers();
    savedLogin();
    await renderDualis();
    const calls = mocks.secureSet.mock.calls;
    const grades = calls.find(([entry]) => entry.key === 'dualis.grades.v1')![0].value;
    const user = JSON.stringify({ username: 'student', password: 'example', site: 'RV' });
    for (let i = 0; i < 2; i++) {
      mocks.secureGet.mockResolvedValueOnce({ value: user }).mockResolvedValueOnce({ value: grades });
      mocks.login.mockRejectedValueOnce(new DualisError('timeout', 'network'));
    }
    const dualis = await renderDualis();
    await act(async () => vi.advanceTimersByTimeAsync(1100));
    expect(dualis().restoreState).toBe('retry');
    expect(dualis().savedAt).toBe(JSON.parse(grades).savedAt);
    expect(dualis().loginState).toBe('failed');
  });

  it('shows saved results during login, updates them and requests semesters only on demand', async () => {
    savedLogin();
    const first = await renderDualis();
    expect(first().loginState).toBe('logged-in');
    const calls = mocks.secureSet.mock.calls;
    const saved = JSON.parse(calls.find(([entry]) => entry.key === 'dualis.grades.v1')![0].value);
    saved.modules = [{ id: 'A', name: 'Mathe', grade: '1,3', credits: '5', passed: true }];
    const credentials = { username: 'student', password: 'example', site: 'RV' };
    mocks.secureGet.mockResolvedValueOnce({ value: JSON.stringify(credentials) })
      .mockResolvedValueOnce({ value: JSON.stringify(saved) });
    let finish!: () => void;
    mocks.login.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    const dualis = await renderDualis();
    expect(dualis().savedAt).toBe(saved.savedAt);
    expect(dualis().dashboard?.modules[0].grade).toBe('1,3');
    expect(dualis().restoreState).toBe('loading');
    const node = document.createElement('div');
    const root = createRoot(node);
    await act(async () => root.render(createElement(DualisView, { dualis: dualis(), page: 'overview' })));
    expect(node.textContent).toContain('Mathe');
    expect(node.textContent).toContain('Wird aktualisiert');
    await act(async () => root.unmount());
    await act(async () => finish());
    expect(dualis().savedAt).toBeUndefined();
    expect(dualis().dashboard?.modules).toEqual([]);
    expect(mocks.semesterNames).not.toHaveBeenCalled();
    await act(async () => dualis().loadExams());
    await act(async () => dualis().loadExams());
    await act(async () => dualis().refresh());
    expect(mocks.semesterNames).toHaveBeenCalledOnce();
    expect(dualis().dashboard?.semesters).toEqual(['WS']);
    await act(async () => dualis().logout());
    expect(mocks.secureRemove).toHaveBeenCalledWith({ key: 'dualis.grades.v1' });
  });

  it('keeps the preference off when signing in without saving the password', async () => {
    const dualis = await renderDualis();
    await act(async () => dualis().login({ username: 'student', password: 'example' }, true, false));
    expect(dualis().prefs.rememberCredentials).toBe(false);
    expect(mocks.secureSet).not.toHaveBeenCalled();
    expect(mocks.secureRemove).toHaveBeenCalledWith({ key: 'dualis.credentials.v1' });
    expect(mocks.secureRemove).toHaveBeenCalledWith({ key: 'dualis.grades.v1' });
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

  it('silently recovers from a single network failure with the same saved login', async () => {
    vi.useFakeTimers();
    savedLogin();
    mocks.login.mockRejectedValueOnce(new DualisError('offline', 'network'));
    const dualis = await renderDualis();
    expect(dualis().restoreState).toBe('loading');
    expect(dualis().error).toBeNull();
    expect(mocks.login).toHaveBeenCalledOnce();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(dualis().loginState).toBe('logged-in');
    expect(mocks.login).toHaveBeenCalledTimes(2);
    expect(mocks.secureRemove).not.toHaveBeenCalled();
  });

  it('keeps manual retry available after exactly two failed attempts', async () => {
    vi.useFakeTimers();
    savedLogin();
    mocks.login.mockRejectedValueOnce(new DualisError('offline', 'network'))
      .mockRejectedValueOnce(new DualisError('offline', 'network'));
    const dualis = await renderDualis();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(dualis().restoreState).toBe('retry');
    expect(mocks.login).toHaveBeenCalledTimes(2);
    await act(async () => dualis().restore());
    expect(dualis().loginState).toBe('logged-in');
  });

  it('cancels pending recovery on sign-out', async () => {
    vi.useFakeTimers();
    savedLogin();
    mocks.login.mockRejectedValueOnce(new DualisError('offline', 'network'));
    const dualis = await renderDualis();
    await act(async () => dualis().logout());
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(mocks.login).toHaveBeenCalledOnce();
    expect(dualis().loginState).toBe('logged-out');
    expect(dualis().restoreState).toBe('idle');
  });

  it('resumes after unlocking again when the first connection failed, without looping', async () => {
    vi.useFakeTimers();
    savedLogin();
    mocks.login.mockRejectedValueOnce(new DualisError('offline', 'network'));
    const root = createRoot(document.createElement('div'));
    let current!: UseDualis;
    function Probe({ active }: { active: boolean }) {
      current = useDualis('RV', undefined, active);
      return null;
    }
    const visit = async (active: boolean) => {
      await act(async () => root.render(createElement(Probe, { active })));
    };
    await visit(true);
    expect(current.restoreState).toBe('loading');
    await visit(true);
    await visit(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(mocks.login).toHaveBeenCalledOnce();
    await visit(true);
    expect(current.loginState).toBe('logged-in');
    await visit(false);
    await visit(true);
    expect(mocks.login).toHaveBeenCalledTimes(2);
    expect(mocks.secureRemove).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });

  it('distinguishes a secure storage failure and never exposes its details', async () => {
    savedLogin();
    vi.useFakeTimers();
    mocks.secureGet.mockRejectedValueOnce(new Error('private detail')).mockRejectedValueOnce(new Error('private detail'));
    const dualis = await renderDualis();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(dualis().error).toContain('Gerätespeicher');
    expect(dualis().error).not.toContain('private detail');
    expect(mocks.login).not.toHaveBeenCalled();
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
    expect(mocks.secureRemove).toHaveBeenCalledWith({ key: 'dualis.credentials.v1' });
    expect(mocks.secureRemove).toHaveBeenCalledWith({ key: 'dualis.grades.v1' });
  });

});
