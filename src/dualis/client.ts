import { Capacitor, CapacitorCookies, CapacitorHttp } from '@capacitor/core';
import {
  DUALIS_ENDPOINT,
  extractAccessToken,
  extractRedirectUrl,
  extractRefreshUrl,
  isTimeoutOrAccessDenied,
  isInvalidDualisLogin,
  parseDocumentList,
  parseExams,
  parseMainPageUrls,
  parseModules,
  parseSemesterOptions,
  parseStudySummary,
  replaceAccessToken,
  withSemesterArgument,
} from './parser';
import {
  DualisCredentials,
  DualisDashboard,
  DualisDocument,
  DualisDocumentPdf,
  DualisExam,
  DualisModule,
  DualisSemester,
  DualisSessionUrls,
} from './types';
import { dualisUsernameFor, siteConfigurationFor, normalizeSiteCode } from '../dhbw/siteConfiguration';

interface HttpResponse {
  status: number;
  data: string;
  headers: Record<string, string>;
  url?: string;
}

type ResponseType = 'text' | 'arraybuffer';
const MAX_PDF_BASE64_LENGTH = Math.ceil(20 * 1024 * 1024 / 3) * 4;

export class DualisError extends Error {
  constructor(
    message: string,
    readonly reason: 'network' | 'invalid-credentials' | 'login-failed' | 'missing-url' | 'parse-failed' | 'document-failed',
    readonly temporary = false,
  ) {
    super(message);
  }
}

export class DualisClient {
  private cookies = new Map<string, string>();
  private credentials: DualisCredentials | null = null;
  private urls: DualisSessionUrls = { semesters: {} };
  private accessToken: string | null = null;
  private sessionGeneration = 0;
  private renewal: Promise<void> | null = null;
  private semesterDetails = new Map<string, Promise<DualisSemester>>();
  private documentLinks = new Map<string, DualisDocument & { downloadUrl: string }>();
  private site: string;

  constructor(site?: string) {
    this.site = site === undefined ? 'RV' : normalizeSiteCode(site);
  }

  setSite(site: string | undefined): void {
    this.site = site === undefined ? 'RV' : normalizeSiteCode(site);
  }

  get isLoggedIn(): boolean {
    return Boolean(this.credentials && this.urls.main && this.accessToken);
  }

  async login(credentials: DualisCredentials): Promise<void> {
    this.sessionGeneration += 1;
    this.renewal = null;
    await this.startSession(credentials);
  }

  private async startSession(credentials: DualisCredentials): Promise<void> {
    const generation = this.sessionGeneration;
    try {
      await this.performLogin(credentials, generation);
    } catch (error) {
      if (generation === this.sessionGeneration) {
        this.credentials = null;
        this.urls = { semesters: {} };
        this.accessToken = null;
        this.cookies.clear();
      }
      throw error;
    }
  }

  private renewSession(): Promise<void> {
    if (this.renewal) return this.renewal;
    if (!this.credentials) throw new DualisError('Bitte melde dich erneut bei Dualis an.', 'login-failed');

    const pending = this.startSession(this.credentials);
    this.renewal = pending;
    const clear = () => { if (this.renewal === pending) this.renewal = null; };
    void pending.then(clear, clear);
    return pending;
  }

  private ensureSession(generation: number): void {
    if (generation !== this.sessionGeneration) {
      throw new DualisError('Die Dualis-Sitzung wurde beendet.', 'login-failed');
    }
  }

  private async performLogin(credentials: DualisCredentials, generation: number): Promise<void> {
    const normalizedCredentials = {
      ...credentials,
      username: normalizeDualisUsername(credentials.username, this.site),
    };
    this.credentials = normalizedCredentials;
    this.semesterDetails.clear();
    this.documentLinks.clear();
    this.cookies.clear();
    await this.clearNativeCookies();
    this.ensureSession(generation);
    this.urls = { semesters: {} };
    this.accessToken = null;

    const loginResponse = await this.request('POST', `${DUALIS_ENDPOINT}/scripts/mgrqispi.dll`, {
      usrname: normalizedCredentials.username,
      pass: normalizedCredentials.password,
      APPNAME: 'CampusNet',
      PRGNAME: 'LOGINCHECK',
      ARGUMENTS: 'clino,usrname,pass,menuno,menu_type,browser,platform',
      clino: '000000000000001',
      // Use the student entry point. The public Home form uses 000324;
      // its dispatch can look successful without an authenticated student menu.
      menuno: '000000',
      menu_type: 'classic',
      browser: '',
      platform: '',
    });

    // Native HTTP redirects may already have delivered the student menu.
    // Inspect the final response before looking for an additional CampusNet refresh.
    let page = loginResponse;
    let pageUrl = page.url ?? DUALIS_ENDPOINT;
    const visited = new Set<string>();
    for (let hop = 0; hop <= 6; hop += 1) {
      this.ensureSession(generation);
      if (new URL(pageUrl).origin !== DUALIS_ENDPOINT) {
        throw new DualisError('Dualis hat eine unerwartete Anmeldeseite geliefert.', 'login-failed');
      }
      if (page.status !== 200) {
        throw new DualisError(`Dualis hat die Anmeldung nicht abgeschlossen (HTTP ${page.status}).`, 'login-failed', page.status === 408 || page.status >= 500);
      }
      if (isInvalidDualisLogin(page.data)) {
        throw new DualisError('Benutzername oder Passwort ist falsch.', 'invalid-credentials');
      }
      const refresh = extractRefreshUrl(header(page.headers, 'refresh'), pageUrl);
      // The first response can still contain the original form alongside a valid Refresh header.
      if (!(hop === 0 && refresh) && isTimeoutOrAccessDenied(page.data)) {
        throw new DualisError(`Anmeldung abgelehnt. ${siteConfigurationFor(this.site).dualis.description}`, 'login-failed');
      }
      const urls = parseMainPageUrls(page.data);
      if (urls.studentResults && urls.courseResults) {
        const token = extractAccessToken(pageUrl) ?? extractAccessToken(urls.studentResults);
        if (!token) throw new DualisError('Dualis hat keine gültige Sitzung geliefert.', 'login-failed');
        this.accessToken = token;
        this.urls = { ...urls, main: pageUrl, semesters: {} };
        return;
      }
      const next = refresh ?? extractRedirectUrl(page.data, pageUrl);
      if (!next && hop === 0) throw new DualisError('Dualis hat keine Sitzung zurückgegeben.', 'login-failed', true);
      if (!next) throw new DualisError('Dualis-Menüpunkte konnten nicht gelesen werden.', 'parse-failed');
      if (new URL(next).origin !== DUALIS_ENDPOINT) {
        throw new DualisError('Dualis hat eine unerwartete Anmeldeseite geliefert.', 'login-failed');
      }
      if (hop === 6 || visited.has(next)) break;
      visited.add(next);
      page = await this.request('GET', next);
      pageUrl = page.url ?? next;
    }
    throw new DualisError('Dualis-Weiterleitung konnte nicht abgeschlossen werden.', 'parse-failed');
  }

  async logout(): Promise<void> {
    const generation = ++this.sessionGeneration;
    this.renewal = null;
    this.semesterDetails.clear();
    this.documentLinks.clear();
    const logoutUrl = this.urls.logout;
    if (logoutUrl) {
      try {
        // The server needs the current session cookie to invalidate it. The
        // local/native cookie stores are cleared only after this best-effort call.
        await this.request('GET', logoutUrl);
      } catch {
        /* Logout ist best-effort; lokale Session wird trotzdem verworfen. */
      }
    }
    if (generation !== this.sessionGeneration) return;
    this.credentials = null;
    this.urls = { semesters: {} };
    this.accessToken = null;
    this.cookies.clear();
    await this.clearNativeCookies();
  }

  async loadDashboard(): Promise<DualisDashboard> {
    this.semesterDetails.clear();
    const url = requireUrl(this.urls.studentResults, 'Prüfungsergebnis-URL fehlt.');
    const html = await this.authenticatedGet(url);
    const summary = parseStudySummary(html);
    const modules = parseModules(html, 'student');
    if (!modules.length && Object.values(summary).every(value => value == null) &&
        !/<tbody\b/i.test(html)) throw new DualisError('Leistungsübersicht fehlt.', 'parse-failed');
    return { summary, modules, semesters: [] };
  }

  async loadSemesterNames(): Promise<string[]> {
    const base = requireUrl(this.urls.courseResults, 'Kursnoten-URL fehlt.');
    const html = await this.authenticatedGet(base);
    const semesters = parseSemesterOptions(html);
    // Jede Semester-URL aus der funktionierenden Basis-URL ableiten (Semesterwert
    // ins dritte ARGUMENTS-Feld schreiben) statt aus dem onchange-Handler.
    for (const semester of semesters) {
      this.urls.semesters[semester.name] = withSemesterArgument(base, semester.value);
    }
    return semesters.map((semester) => semester.name);
  }

  loadSemester(name: string): Promise<DualisSemester> {
    const cached = this.semesterDetails.get(name);
    if (cached) return cached;
    const pending = this.fetchSemester(name);
    this.semesterDetails.set(name, pending);
    pending.catch(() => {
      if (this.semesterDetails.get(name) === pending) this.semesterDetails.delete(name);
    });
    return pending;
  }

  private async fetchSemester(name: string): Promise<DualisSemester> {
    if (!this.urls.semesters[name]) {
      await this.loadSemesterNames();
    }
    const url = requireUrl(this.urls.semesters[name], `Semester "${name}" wurde nicht gefunden.`);
    const html = await this.authenticatedGet(url);
    return { name, modules: parseModules(html, 'course') };
  }

  async loadModuleExams(module: DualisModule): Promise<DualisExam[]> {
    let url = module.detailsUrl;
    if (!url) {
      // Some overview rows only have a fragment. Look up the exact module code
      // on demand, reusing semester pages already visited in this session.
      const generation = this.sessionGeneration;
      let names = Object.keys(this.urls.semesters);
      if (!names.length) names = await this.loadSemesterNames();
      for (const name of names) {
        this.ensureSession(generation);
        const semester = await this.loadSemester(name);
        this.ensureSession(generation);
        url = semester.modules.find(item => item.id === module.id && item.detailsUrl)?.detailsUrl;
        if (url) break;
      }
    }
    if (!url) return [];
    return parseExams(await this.authenticatedGet(url));
  }

  async loadDocuments(): Promise<DualisDocument[]> {
    const documents = await this.readDocumentList();
    return documents.map(({ id, title, date, time }) => ({ id, title, date, time }));
  }

  async downloadDocument(id: string): Promise<DualisDocumentPdf> {
    if (!this.isLoggedIn) throw new DualisError('Bitte melde dich zuerst bei Dualis an.', 'login-failed');
    const generation = this.sessionGeneration;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      // Use the links from the latest list in this session. A re-login clears
      // them because CampusNet generates new download URLs.
      const document = this.documentLinks.get(id) ?? (await this.readDocumentList()).find((item) => item.id === id);
      this.ensureSession(generation);
      if (!document) throw new DualisError('Dieses Dokument ist nicht mehr verfügbar. Aktualisiere die Liste.', 'document-failed');
      const response = await this.request('GET', document.downloadUrl, undefined, 'arraybuffer');
      this.ensureSession(generation);

      const contentType = (header(response.headers, 'content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (response.status === 200 && (contentType === 'application/pdf' || contentType === 'application/octet-stream') &&
          response.data.startsWith('JVBERi0')) {
        if (response.data.length > MAX_PDF_BASE64_LENGTH) {
          throw new DualisError('Das PDF ist zu groß für die Vorschau.', 'document-failed');
        }
        const date = document.date ? ` · ${document.date}` : '';
        return { title: `${document.title}${date}`, base64: response.data };
      }

      const needsLogin = response.status === 401 || response.status === 403 ||
        (contentType.includes('html') && isTimeoutOrAccessDenied(readHtmlResponse(response.data)));
      if (!needsLogin || attempt > 0) break;
      await this.renewSession();
      this.ensureSession(generation);
    }
    throw new DualisError('Dualis hat kein lesbares PDF geliefert.', 'document-failed');
  }

  private async readDocumentList() {
    if (!this.isLoggedIn) throw new DualisError('Bitte melde dich zuerst bei Dualis an.', 'login-failed');
    const generation = this.sessionGeneration;
    const html = await this.authenticatedGet(requireUrl(this.urls.documents, 'Die Dokumentenliste fehlt.'));
    this.ensureSession(generation);
    const documents = parseDocumentList(html);
    if (documents === null) throw new DualisError('Die Dokumentenliste konnte nicht gelesen werden.', 'parse-failed');
    this.documentLinks = new Map(documents.map((document) => [document.id, document]));
    return documents;
  }

  private async authenticatedGet(url: string): Promise<string> {
    let response = await this.request('GET', replaceAccessToken(url, this.accessToken));
    if (response.status !== 401 && response.status !== 403 && !isTimeoutOrAccessDenied(response.data)) {
      if (response.status >= 400) throw new DualisError('Dualis ist gerade nicht erreichbar.', 'network');
      return response.data;
    }

    await this.renewSession();
    response = await this.request('GET', replaceAccessToken(url, this.accessToken));
    if (response.status >= 400 || isTimeoutOrAccessDenied(response.data)) {
      throw new DualisError('Dualis ist gerade nicht erreichbar.', 'network');
    }
    return response.data;
  }

  private async request(method: 'GET' | 'POST', url: string, body?: Record<string, string>, responseType: ResponseType = 'text'): Promise<HttpResponse> {
    try {
      const generation = this.sessionGeneration;
      let currentMethod = method;
      let currentUrl = url;
      let currentBody = body;

      // CapacitorHttp uses URLSession on iOS. URLSession follows redirects
      // automatically, which hides the intermediate Location response that
      // CampusNet uses to transfer the authenticated session. Handle native
      // redirects explicitly so cookies and the session token stay aligned.
      for (let redirectCount = 0; redirectCount < 6; redirectCount += 1) {
        const response = await this.requestOnce(currentMethod, currentUrl, currentBody, responseType);
        this.ensureSession(generation);
        this.storeCookies(response.headers);
        await this.discardNativeCookieJar(currentUrl);
        this.ensureSession(generation);

        if (!Capacitor.isNativePlatform() || !isRedirect(response.status)) return { ...response, url: response.url ?? currentUrl };

        const location = header(response.headers, 'location');
        if (!location) return response;

        currentUrl = new URL(location, currentUrl).toString();
        if (new URL(currentUrl).origin !== DUALIS_ENDPOINT) throw new DualisError('Unerwartete Dualis-Weiterleitung.', 'network');
        if (response.status === 301 || response.status === 302 || response.status === 303) {
          currentMethod = 'GET';
          currentBody = undefined;
        }
      }

      throw new DualisError('Dualis-Weiterleitung konnte nicht abgeschlossen werden.', 'network');
    } catch (error) {
      if (error instanceof DualisError) throw error;
      throw new DualisError('Dualis ist gerade nicht erreichbar.', 'network');
    }
  }

  private async requestOnce(
    method: 'GET' | 'POST',
    url: string,
    body: Record<string, string> | undefined,
    responseType: ResponseType,
  ): Promise<HttpResponse> {
    const headers: Record<string, string> = {
      Accept: responseType === 'arraybuffer' ? 'application/pdf' : 'text/html,application/xhtml+xml',
      ...this.cookieHeader(),
    };

    if (Capacitor.isNativePlatform()) {
      const options = {
        url,
        headers: method === 'POST' ? { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' } : headers,
        responseType,
        // Keep Location and Set-Cookie from each CampusNet hop visible to JS.
        disableRedirects: true,
      };
      const res =
        method === 'GET'
          ? await CapacitorHttp.get(options)
          : await CapacitorHttp.post({
              ...options,
              data: new URLSearchParams(body).toString(),
            });
      return {
        status: res.status,
        data: typeof res.data === 'string' ? res.data : String(res.data ?? ''),
        headers: normalizeHeaders(res.headers ?? {}),
      };
    }

    const proxied = toDevProxyUrl(url);
    const res = await fetch(proxied, {
      method,
      headers: method === 'POST' ? { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' } : headers,
      body: method === 'POST' ? new URLSearchParams(body).toString() : undefined,
      redirect: responseType === 'arraybuffer' ? 'error' : 'follow',
    });
    return {
      status: res.status,
      data: responseType === 'arraybuffer' && !res.headers.get('content-type')?.includes('html')
        ? encodeBase64(await res.arrayBuffer()) : await res.text(),
      headers: normalizeHeaders(Object.fromEntries(res.headers.entries())),
      url: res.url ? res.url.replace(/^.*\/dualis(?=\/)/, DUALIS_ENDPOINT) : url,
    };
  }

  private cookieHeader(): Record<string, string> {
    const value = Array.from(this.cookies.entries())
      .map(([name, cookieValue]) => `${name}=${cookieValue}`)
      .join('; ');
    return value ? { Cookie: value } : {};
  }

  private storeCookies(headers: Record<string, string>): void {
    const raw = header(headers, 'set-cookie');
    if (!raw) return;

    for (const [name, value] of parseSetCookieHeader(raw)) {
      this.cookies.set(name, value);
    }
  }

  /**
   * Android installiert über CapacitorCookies unabhängig von
   * `CapacitorCookies.enabled` einen globalen CookieHandler. Der schreibt
   * jedes Set-Cookie in den WebView-Cookie-Jar und hängt es beim nächsten
   * Request als ZWEITEN Cookie-Header an. Beide Header werden zusammengefasst
   * — am Server kommt `cnsc=<wert>,cnsc=<wert>` an. Cookie-Werte werden mit
   * `; ` getrennt, nicht mit `,`, also liest CampusNet einen einzigen Cookie
   * mit unbrauchbarem Wert und liefert wieder das Loginformular.
   *
   * Der Jar wird deshalb nach jeder Antwort geleert. Alleinige Quelle der
   * Session bleibt `this.cookies` im Speicher — genau wie vorgesehen.
   *
   * Nur Android: iOS zeigt das Verhalten nicht, und ein dort funktionierender
   * Login soll nicht auf Verdacht angefasst werden.
   */
  private async discardNativeCookieJar(url: string): Promise<void> {
    if (Capacitor.getPlatform() !== 'android') return;
    try {
      // Mit der Request-URL leeren, nicht mit der Origin: CampusNet sendet
      // den Cookie ohne Path-Attribut, der WebView leitet den Pfad deshalb
      // aus der Request-URL ab (/scripts). Ein Aufruf auf die Origin fragt
      // Pfad / ab und findet den Cookie nicht.
      await CapacitorCookies.clearCookies({ url });
    } catch {
      // Ohne nativen Cookie-Speicher gibt es auch nichts zu leeren.
    }
  }

  private async clearNativeCookies(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      // Beide Pfadebenen: Der Session-Cookie hängt an /scripts, ein Aufruf
      // allein auf die Origin würde ihn nicht erfassen.
      await CapacitorCookies.clearCookies({ url: DUALIS_ENDPOINT });
      await CapacitorCookies.clearCookies({ url: `${DUALIS_ENDPOINT}/scripts/mgrqispi.dll` });
    } catch {
      // The in-memory cookie map is still cleared if native cookie cleanup is unavailable.
    }
  }
}

function readHtmlResponse(data: string): string {
  if (data.trimStart().startsWith('<')) return data;
  try {
    return atob(data.slice(0, 16_384));
  } catch {
    return '';
  }
}

function encodeBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  if (Math.ceil(bytes.length / 3) * 4 > MAX_PDF_BASE64_LENGTH) {
    throw new DualisError('Das PDF ist zu groß für die Vorschau.', 'document-failed');
  }
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

export function normalizeDualisUsername(username: string, site = 'RV'): string {
  return dualisUsernameFor(username, site);
}

/**
 * CampusNet currently emits the session cookie as `cnsc =...` (with a space
 * before `=`). Trim the cookie name as well as the value before constructing a
 * Cookie header; otherwise native iOS requests send `cnsc ` and lose the
 * authenticated session after the redirect.
 */
export function parseSetCookieHeader(raw: string): Array<[name: string, value: string]> {
  const cookies: Array<[string, string]> = [];
  for (const part of raw.split(/,(?=\s*[^;,]+=)/)) {
    const cookie = part.split(';')[0]?.trim();
    const separator = cookie?.indexOf('=') ?? -1;
    if (!cookie || separator < 1) continue;

    const name = cookie.slice(0, separator).trim();
    const value = cookie.slice(separator + 1).trim();
    if (name) cookies.push([name, value]);
  }
  return cookies;
}

function requireUrl(url: string | undefined, message: string): string {
  if (!url) throw new DualisError(message, 'missing-url');
  return url;
}

function normalizeHeaders(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), String(value)]));
}

function header(headers: Record<string, string>, name: string): string | undefined {
  return headers[name.toLowerCase()];
}

function isRedirect(status: number): boolean {
  return status >= 300 && status < 400;
}

function toDevProxyUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.origin !== DUALIS_ENDPOINT) return url;
  return `/dualis${parsed.pathname}${parsed.search}`;
}
