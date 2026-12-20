/**
 * Cookie-Transport des DualisClient unter Android.
 *
 * CapacitorCookies installiert beim Start unabhängig von
 * `CapacitorCookies.enabled` einen globalen CookieHandler. Der schreibt jedes
 * Set-Cookie in den WebView-Cookie-Jar und hängt es beim nächsten Request als
 * ZWEITEN Cookie-Header an. Beide Header werden zusammengefasst, am Server
 * kommt `cnsc=<wert>,cnsc=<wert>` an — Cookie-Werte werden aber mit `; `
 * getrennt, nicht mit `,`.
 *
 * Auf dem Gerät gegen einen Echo-Endpunkt gemessen, mit erfundenen Werten:
 *   gesendet:   cnsc=MANUELL
 *   angekommen: cnsc=MANUELL,cnsc=VOMSERVER
 *
 * Der Jar muss deshalb nach jeder Antwort geleert werden — und zwar mit der
 * Request-URL: CampusNet sendet den Cookie ohne Path-Attribut, der WebView
 * leitet den Pfad dann aus der Request-URL ab (/scripts). Ein Aufruf auf die
 * Origin fragt Pfad / ab und findet den Cookie nicht.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const clearCookies = vi.fn(async (_options: { url: string }) => {});
const httpGet = vi.fn();
const httpPost = vi.fn();
let platform = 'android';

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    getPlatform: () => platform,
    isNativePlatform: () => platform !== 'web',
  },
  CapacitorCookies: { clearCookies },
  CapacitorHttp: {
    get: (...args: unknown[]) => httpGet(...args),
    post: (...args: unknown[]) => httpPost(...args),
  },
}));

const { DualisClient } = await import('../src/dualis/client');

const TOKEN = '000000000000001';
const DISPATCH = `/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=STARTPAGE_DISPATCH&ARGUMENTS=-N${TOKEN},-N000019,`;
const MAIN_PAGE = `<html><body>
  <a class="link000307" href="/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=COURSERESULTS&ARGUMENTS=-N${TOKEN},-N000307,">Noten</a>
  <a class="link000310" href="/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=STUDENT_RESULT&ARGUMENTS=-N${TOKEN},-N000310,">Leistungen</a>
</body></html>`;

const credentials = { username: 'ab1234', password: 'secret' };

beforeEach(() => {
  platform = 'android';
  clearCookies.mockClear();
  httpGet.mockReset();
  httpPost.mockReset();
  httpPost.mockResolvedValue({
    status: 200,
    data: '<html></html>',
    // CampusNet setzt den Cookie ohne Path — genau das erzeugt die Pfadbindung.
    headers: { Refresh: `0; URL=${DISPATCH}`, 'Set-Cookie': 'cnsc=SESSION; HttpOnly; secure' },
  });
  httpGet.mockResolvedValue({ status: 200, data: MAIN_PAGE, headers: {} });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Alle URLs, mit denen der Jar geleert wurde. */
function clearedUrls(): string[] {
  return clearCookies.mock.calls.map(([options]) => options.url);
}

describe('Dualis-Cookie-Transport unter Android', () => {
  it('identifies an explicit rejection received from Dualis', async () => {
    httpPost.mockResolvedValue({ status: 200, data: '<p>Benutzername oder Passwort ist falsch.</p>', headers: {} });

    await expect(new DualisClient('RV').login(credentials)).rejects.toMatchObject({ reason: 'invalid-credentials', temporary: false });
  });

  it('does not identify a temporary response or a generic login screen as bad credentials', async () => {
    httpPost.mockResolvedValueOnce({ status: 503, data: '<p>Vorübergehend nicht erreichbar</p>', headers: {} });
    httpPost.mockResolvedValueOnce({ status: 200, data: '<form>Bitte Benutzername und Passwort eingeben</form>', headers: {} });
    const client = new DualisClient('RV');

    await expect(client.login(credentials)).rejects.toMatchObject({ reason: 'login-failed', temporary: true });
    await expect(client.login(credentials)).rejects.toMatchObject({ reason: 'login-failed', temporary: true });
  });

  it('leert den nativen Cookie-Jar nach jeder Antwort', async () => {
    await new DualisClient('RV').login(credentials);

    const responses = httpPost.mock.calls.length + httpGet.mock.calls.length;
    // login() leert den Jar zusätzlich vorab — deshalb mindestens.
    expect(clearCookies.mock.calls.length).toBeGreaterThanOrEqual(responses);
  });

  it('leert für jede angefragte URL genau diese URL', async () => {
    // Der Session-Cookie hängt ohne Path-Attribut am Verzeichnis der
    // Request-URL. Nur ein Aufruf mit derselben URL liegt sicher in seinem
    // Pfad-Scope; die blanke Origin fragt Pfad / ab und erfasst ihn nicht.
    await new DualisClient('RV').login(credentials);

    const requested = [...httpPost.mock.calls, ...httpGet.mock.calls].map(
      ([options]) => (options as { url: string }).url,
    );
    expect(requested.length).toBeGreaterThan(0);
    for (const url of requested) {
      expect(clearedUrls(), `kein clearCookies für ${url}`).toContain(url);
    }
  });

  it('räumt auch beim Anmelden auf der Skriptebene auf', async () => {
    await new DualisClient('RV').login(credentials);

    expect(clearedUrls()).toContain('https://dualis.dhbw.de/scripts/mgrqispi.dll');
  });

  it('sendet den Session-Cookie genau einmal und ungeteilt', async () => {
    await new DualisClient('RV').login(credentials);

    const cookieHeaders = httpGet.mock.calls
      .map(([options]) => (options as { headers: Record<string, string> }).headers.Cookie)
      .filter(Boolean);
    expect(cookieHeaders.length).toBeGreaterThan(0);
    for (const value of cookieHeaders) {
      expect(value).toBe('cnsc=SESSION');
      expect(value).not.toContain(',');
    }
  });

  it('rührt den nativen Jar pro Antwort auf anderen Plattformen nicht an', async () => {
    // iOS zeigt die Verdopplung nicht; das Verhalten bleibt dort unverändert.
    platform = 'ios';
    clearCookies.mockClear();

    await new DualisClient('RV').login(credentials);

    expect(clearedUrls()).toEqual([
      'https://dualis.dhbw.de',
      'https://dualis.dhbw.de/scripts/mgrqispi.dll',
    ]);
  });
});

describe('Dualis-Anmeldung für VS unter iOS', () => {
  it('continues to follow the initial Refresh even if the response contains a login form', async () => {
    platform = 'ios';
    httpPost.mockResolvedValueOnce({ status: 200, data: '<form id="cn_loginForm"></form>', headers: { Refresh: '0; URL=' + DISPATCH } });
    const client = new DualisClient('RV');
    await client.login(credentials);
    expect(client.isLoggedIn).toBe(true);
  });

  it('rejects a redirect to a different origin before sending another request', async () => {
    platform = 'ios';
    httpPost.mockResolvedValueOnce({ status: 200, data: '', headers: { Refresh: '0; URL=https://elsewhere.invalid/' } });
    await expect(new DualisClient('RV').login(credentials)).rejects.toMatchObject({ reason: 'login-failed' });
    expect(httpGet).not.toHaveBeenCalled();
  });

  it('accepts the final student menu after an HTTP redirect without requiring another refresh', async () => {
    platform = 'ios';
    httpPost.mockResolvedValueOnce({ status: 302, data: '', headers: { Location: DISPATCH } });
    const client = new DualisClient('RV');
    await client.login(credentials);
    expect(client.isLoggedIn).toBe(true);
    expect(httpGet).toHaveBeenCalledOnce();
  });

  it('folgt weiteren Refresh-Headern bis zum Studentenmenü und normalisiert die Matrikelnummer', async () => {
    platform = 'ios';
    httpGet.mockResolvedValueOnce({ status: 200, data: '<html></html>', headers: { Refresh: `0; URL=/scripts/mgrqispi.dll?PRGNAME=MENU&ARGUMENTS=-N${TOKEN}` } });
    httpGet.mockResolvedValueOnce({ status: 200, data: MAIN_PAGE, headers: {} });
    const client = new DualisClient('VS');
    await client.login({ username: '1234567', password: 'synthetic-test-only' });
    expect(new URLSearchParams(httpPost.mock.calls[0][0].data).get('usrname')).toBe('d1234567h@dhbw-vs.de');
    expect(httpGet).toHaveBeenCalledTimes(2);
    expect(client.isLoggedIn).toBe(true);
  });
  it('erkennt ein zurückgeliefertes Loginformular als abgelehnte Anmeldung', async () => {
    platform = 'ios';
    httpGet.mockResolvedValue({ status: 200, data: '<form id="newLogin"><input name="usrname"><input name="pass" type="password"></form>', headers: {} });
    const client = new DualisClient('VS');
    await expect(client.login({ username: '1234567', password: 'synthetic-test-only' })).rejects.toMatchObject({ reason: 'login-failed' });
    expect(client.isLoggedIn).toBe(false);
  });
  it('behält bei unbekanntem Menü keine erfolgreich wirkende Sitzung zurück', async () => {
    platform = 'ios';
    httpGet.mockResolvedValue({ status: 200, data: '<html>Unbekanntes Menü</html>', headers: {} });
    const client = new DualisClient('VS');
    await expect(client.login({ username: '1234567', password: 'synthetic-test-only' })).rejects.toMatchObject({ reason: 'parse-failed' });
    expect(client.isLoggedIn).toBe(false);
  });
  it('begrenzt eine zyklische Weiterleitung und gibt die Sitzung frei', async () => {
    platform = 'ios';
    httpGet.mockResolvedValue({ status: 200, data: '', headers: { Refresh: `0; URL=${DISPATCH}` } });
    const client = new DualisClient('VS');
    await expect(client.login({ username: '1234567', password: 'synthetic-test-only' })).rejects.toMatchObject({ reason: 'parse-failed' });
    expect(httpGet).toHaveBeenCalledOnce();
    expect(client.isLoggedIn).toBe(false);
  });
});

describe('Dualis-Dokumente in derselben Sitzung', () => {
  const documentMenu = `/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=CREATEDOCUMENT&ARGUMENTS=-N${TOKEN},-N000339,`;
  const documentList = `<h1>Dokumente</h1><table><tbody>
    <tr><th>Name</th><th>Datum</th><th>Zeit</th><th>Status</th></tr>
    <tr><td>Studienbescheinigung</td><td>12.12.26</td><td>09:30</td><td><a href="/scripts/filetransfer.exe?mock-short-lived-id">Download</a></td></tr>
    <tr><td>Externes PDF</td><td>12.12.26</td><td>09:30</td><td><a href="https://example.invalid/scripts/filetransfer.exe?q">Download</a></td></tr>
    </tbody></table>`;
  const pdf = btoa('%PDF-1.4\nsynthetic bytes');

  async function signIn() {
    httpGet.mockResolvedValueOnce({
      status: 200,
      data: MAIN_PAGE + `<a href="${documentMenu}">Meine Dokumente</a>`,
      headers: {},
    });
    const client = new DualisClient('RV');
    await client.login(credentials);
    return client;
  }

  it('liest Metadaten und PDF mit dem vorhandenen Cookie und ohne zweiten Login', async () => {
    const client = await signIn();
    httpGet.mockResolvedValueOnce({ status: 200, data: documentList, headers: {} });
    const [document] = await client.loadDocuments();
    expect(document).toEqual({
      id: expect.any(String), title: 'Studienbescheinigung', date: '12.12.26', time: '09:30',
    });
    httpGet.mockResolvedValueOnce({ status: 200, data: pdf, headers: { 'Content-Type': 'application/pdf' } });
    await expect(client.downloadDocument(document.id)).resolves.toEqual({
      title: 'Studienbescheinigung · 12.12.26', base64: pdf,
    });
    expect(httpGet).toHaveBeenLastCalledWith(expect.objectContaining({
      url: 'https://dualis.dhbw.de/scripts/filetransfer.exe?mock-short-lived-id',
      headers: { Cookie: 'cnsc=SESSION', Accept: 'application/pdf' },
      responseType: 'arraybuffer',
    }));
    expect(httpPost).toHaveBeenCalledTimes(1);
    expect(httpGet.mock.calls.filter(([request]) => request.url.includes('CREATEDOCUMENT'))).toHaveLength(1);
  });

  it('holt nach abgelaufener Sitzung einen frischen Dokumentlink', async () => {
    const client = await signIn();
    httpGet.mockResolvedValueOnce({ status: 200, data: documentList, headers: {} });
    const [document] = await client.loadDocuments();
    httpGet.mockResolvedValueOnce({ status: 403, data: 'Zugriff verweigert', headers: {} });
    httpGet.mockResolvedValueOnce({
      status: 200, data: MAIN_PAGE + `<a href="${documentMenu}">Meine Dokumente</a>`, headers: {},
    });
    httpGet.mockResolvedValueOnce({
      status: 200, data: documentList.replace('mock-short-lived-id', 'new-mock-id'), headers: {},
    });
    httpGet.mockResolvedValueOnce({ status: 200, data: pdf, headers: { 'content-type': 'application/pdf' } });

    await expect(client.downloadDocument(document.id)).resolves.toMatchObject({ base64: pdf });
    expect(httpPost).toHaveBeenCalledTimes(2);
    expect(httpGet).toHaveBeenLastCalledWith(expect.objectContaining({
      url: 'https://dualis.dhbw.de/scripts/filetransfer.exe?new-mock-id',
    }));
  });

  it('verwirft eine Dokumentenantwort, wenn sich der Nutzer inzwischen abgemeldet hat', async () => {
    const client = await signIn();
    let reply!: (response: { status: number; data: string; headers: Record<string, string> }) => void;
    httpGet.mockImplementationOnce(() => new Promise(resolve => { reply = resolve; }));
    const pending = client.loadDocuments();
    const rejected = expect(pending).rejects.toMatchObject({ reason: 'login-failed' });
    await client.logout();
    reply({ status: 200, data: documentList, headers: {} });
    await rejected;
    await expect(client.loadDocuments()).rejects.toMatchObject({ reason: 'login-failed' });
  });

  it('lehnt HTML oder andere Bytes selbst bei einem PDF-Header ab', async () => {
    const client = await signIn();
    httpGet.mockResolvedValueOnce({ status: 200, data: documentList, headers: {} });
    const [document] = await client.loadDocuments();
    httpGet.mockResolvedValueOnce({ status: 200, data: btoa('<html></html>'), headers: { 'content-type': 'application/pdf' } });
    await expect(client.downloadDocument(document.id)).rejects.toMatchObject({ reason: 'document-failed' });
  });
});

it('reads the overview once without requesting the exams page', async () => {
  const client = new DualisClient('RV');
  await client.login(credentials);
  httpGet.mockClear();
  httpGet.mockResolvedValueOnce({ status: 200, headers: {}, data:
    '<table><tbody><tr><td>M101</td><td>Mathe</td><td></td><td>5</td><td>1,3</td><td></td></tr></tbody></table>' });
  const dashboard = await client.loadDashboard();
  expect(dashboard.modules[0].grade).toBe('1,3');
  expect(httpGet).toHaveBeenCalledOnce();
  expect(httpGet.mock.calls[0][0].url).toContain('STUDENT_RESULT');
  httpGet.mockResolvedValueOnce({ status: 503, data: 'Unavailable', headers: {} });
  await expect(client.loadDashboard()).rejects.toMatchObject({ reason: 'network' });
});

it('resolves missing overview links by module code only on demand and reuses the semester page', async () => {
  const client = new DualisClient('RV');
  await client.login(credentials);
  httpGet.mockClear();
  const page = (data: string) => ({ data, headers: {}, status: 200 });
  const module = { id: 'M101', name: 'Mathe', grade: '1,7', credits: '5', passed: true };
  httpGet.mockResolvedValueOnce(page('<select id="semester"><option value="24">WS</option></select>'))
    .mockResolvedValueOnce(page(`<table><tr><td>M101</td><td>Mathe</td><td>1,7</td><td>5</td><td>bestanden</td>
       <td><a href="/scripts/mgrqispi.dll?PRGNAME=DETAILS&ARGUMENTS=-N${TOKEN}">Details</a></td></tr></table>`))
    .mockResolvedValueOnce(page('<table><tr><td>WS</td><td>Statistik</td><td></td><td>1,3</td></tr></table>'));
  expect(await client.loadModuleExams(module)).toMatchObject([{ name: 'Statistik', grade: '1,3' }]);
  expect(httpGet.mock.calls[2][0].url).toContain('PRGNAME=DETAILS');
  expect(await client.loadModuleExams({ ...module, id: 'M102' })).toEqual([]);
  expect(httpGet).toHaveBeenCalledTimes(3);
});
