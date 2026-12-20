import { DualisDocument, DualisExam, DualisModule, DualisSemester, DualisSessionUrls, DualisStudySummary } from './types';

export const DUALIS_ENDPOINT = 'https://dualis.dhbw.de';

const TOKEN_RE = /ARGUMENTS=-N(\d{15})/;

export function extractAccessToken(url: string): string | null {
  return TOKEN_RE.exec(url)?.[1] ?? null;
}

export function replaceAccessToken(url: string, token: string | null): string {
  if (!token) return url;
  return url.replace(/ARGUMENTS=-N\d{15}/, `ARGUMENTS=-N${token}`);
}

export function extractRefreshUrl(refreshHeader: string | undefined, endpoint = DUALIS_ENDPOINT): string | null {
  if (!refreshHeader) return null;
  const urlPart = refreshHeader.match(/url=([^;]+)/i)?.[1]?.trim();
  if (!urlPart) return null;
  try { return absoluteUrl(decodeHtml(urlPart.replace(/^['"]|['"]$/g, '')), endpoint); }
  catch { return null; }
}

export function extractRedirectUrl(html: string, endpoint = DUALIS_ENDPOINT): string | null {
  const doc = parseHtml(html);
  const meta = Array.from(doc.querySelectorAll('meta')).find((element) => element.getAttribute('http-equiv')?.toLowerCase() === 'refresh');
  const fromMeta = extractRefreshUrl(meta?.getAttribute('content') ?? undefined, endpoint);
  if (fromMeta) return fromMeta;

  const fromLocation = html.match(/(?:window\.)?location(?:\.href)?\s*=\s*["']([^"']+)["']/i)?.[1];
  if (fromLocation) return absoluteUrl(decodeHtml(fromLocation.trim()), endpoint);

  const fromReplace = html.match(/location\.replace\(["']([^"']+)["']\)/i)?.[1];
  if (fromReplace) return absoluteUrl(decodeHtml(fromReplace.trim()), endpoint);

  return null;
}

export function parseMainPageUrls(html: string, endpoint = DUALIS_ENDPOINT): DualisSessionUrls {
  const doc = parseHtml(html);
  const urls: DualisSessionUrls = { semesters: {} };
  // The menu classes are stable on the desktop page, but CampusNet can emit
  // a different class set for native/mobile user agents. PRGNAME is the
  // actual semantic identifier and is therefore the safer fallback.
  urls.courseResults = hrefByClass(doc, 'link000307', endpoint) ?? hrefByProgram(doc, 'COURSERESULTS', endpoint);
  urls.studentResults = hrefByClass(doc, 'link000310', endpoint) ?? hrefByProgram(doc, 'STUDENT_RESULT', endpoint);
  urls.monthlySchedule = hrefByClass(doc, 'link000031', endpoint) ?? hrefByProgram(doc, 'SCHEDULE', endpoint);
  const documents = hrefByProgram(doc, 'CREATEDOCUMENT', endpoint);
  if (documents && isDualisRoute(documents, endpoint, '/scripts/mgrqispi.dll')) urls.documents = documents;
  urls.logout = hrefById(doc, 'logoutButton', endpoint) ?? hrefByProgram(doc, 'LOGOUT', endpoint);
  return urls;
}

export function parseDocumentList(html: string, endpoint = DUALIS_ENDPOINT): Array<DualisDocument & { downloadUrl: string }> | null {
  const page = parseHtml(html);
  const documents: Array<DualisDocument & { downloadUrl: string }> = [];
  const occurrences = new Map<string, number>();
  for (const row of page.querySelectorAll('tr')) {
    const cells = Array.from(row.children).filter((cell) => cell.tagName === 'TD');
    if (cells.length < 4) continue;
    const href = cells.slice(3).flatMap((cell) => Array.from(cell.querySelectorAll('a[href]')))
      .map((link) => link.getAttribute('href'))
      .find((value): value is string => Boolean(value && isDualisRoute(value, endpoint, '/scripts/filetransfer.exe')));
    const title = elementText(cells[0]);
    if (!href || !title) continue;
    const date = elementText(cells[1]);
    const time = elementText(cells[2]);
    const rowKey = JSON.stringify([title, date, time]);
    const occurrence = occurrences.get(rowKey) ?? 0;
    occurrences.set(rowKey, occurrence + 1);
    documents.push({ id: JSON.stringify([title, date, time, occurrence]), title, date, time, downloadUrl: absoluteUrl(href, endpoint) });
  }
  if (documents.length > 0 || Array.from(page.querySelectorAll('h1')).some((heading) =>
    /^(?:Dokumente(?: von)?|Meine Dokumente|(?:My )?Documents)\b/i.test(elementText(heading)))) {
    return documents;
  }
  return null;
}

function isDualisRoute(value: string, endpoint: string, pathname: string): boolean {
  try {
    const url = new URL(value, endpoint);
    return url.origin === new URL(endpoint).origin && !url.username && !url.password &&
      url.pathname.toLowerCase() === pathname && url.search.length > 1;
  } catch {
    return false;
  }
}

export function parseStudySummary(html: string): DualisStudySummary {
  const doc = parseHtml(html);
  // Extra tables (e.g. Zusatzmodule) must not change which totals we read.
  const rows = Array.from(doc.querySelectorAll('tr'))
    .filter(row => /GPA|Credits|Summe/i.test(row.firstElementChild?.textContent ?? '') && !row.querySelector('table'))
    .map(row => Array.from(row.children, elementText));
  const valueFor = (label: RegExp) => {
    const cells = rows.find(row => label.test(row[0] ?? ''));
    if (!cells) return null;
    const value = cells.find(cell => /^\d+(?:[.,]\d+)?$/.test(cell));
    return parseNumber(value ?? cells[0].split(':')[1]);
  };
  const totalRow = rows.findIndex(row => /^(?:Erforderliche|Benotete) Credits\b/i.test(row[0] ?? ''));
  const sum = rows.slice(0, totalRow < 0 ? rows.length : totalRow).reverse()
    .find(row => /^Summe\b/i.test(row[0]) && !/Zusatzmodule/i.test(row[0]));
  // Older layouts use different headings but the same two summary blocks.
  const bodies = doc.querySelectorAll('tbody');
  const legacyGpa = bodies[1]?.querySelectorAll('tr');
  const legacyCredits = bodies[0]?.querySelectorAll('tr');
  const last = legacyCredits?.[legacyCredits.length - 1];
  const previous = legacyCredits?.[legacyCredits.length - 2];
  const gpaAt = (index: number) => parseNumber(elementText(legacyGpa?.[index]?.querySelectorAll('th')[1]));
  return {
    gpaTotal: valueFor(/^(?:Gesamt[- ]GPA|GPA gesamt)\b/i) ?? gpaAt(0),
    gpaMainModules: valueFor(/^(?:Hauptfach[- ]GPA|GPA Hauptmodule|Hauptmodul[- ]GPA)\b/i) ?? gpaAt(1),
    creditsTotal: valueFor(/^(?:Erforderliche|Benotete) Credits\b/i) ??
      parseNumber(elementText(last?.children[0]).split(':')[1]),
    creditsGained: parseNumber(sum?.slice(1).find(cell => /^\d+(?:[.,]\d+)?$/.test(cell))) ??
      (previous && !/Zusatzmodule/i.test(elementText(previous)) ? parseNumber(elementText(previous.children[2])) : null),
  };
}

export interface DualisSemesterOption {
  name: string;
  value: string;
}

/**
 * Liest die Semester-Auswahl (Name + option-value). Die zugehörige URL wird
 * NICHT hier gebaut, sondern im Client aus der funktionierenden
 * COURSERESULTS-Basis-URL abgeleitet (siehe withSemesterArgument) — der
 * onchange-Handler von CampusNet ist dafür zu fragil.
 */
export function parseSemesterOptions(html: string): DualisSemesterOption[] {
  const doc = parseHtml(html);
  const semester = doc.querySelector<HTMLSelectElement>('select#semester, select[name="semester"]');
  if (!semester) return [];

  return Array.from(semester.querySelectorAll('option'))
    .map((option) => ({ name: cleanText(option.textContent), value: option.getAttribute('value') ?? '' }))
    .filter((option) => Boolean(option.name && option.value));
}

/**
 * Baut die COURSERESULTS-URL für ein bestimmtes Semester, indem im dritten
 * ARGUMENTS-Feld der Semesterwert gesetzt wird. CampusNet erwartet
 * `ARGUMENTS=-N<sessionToken>,-N<menuNo>,-N<semesterValue>` (die Basis-URL
 * liefert die ersten beiden Felder korrekt, das dritte ist leer = aktuelles
 * Semester). Kommas dürfen NICHT URL-kodiert werden.
 */
export function withSemesterArgument(courseResultsUrl: string, semesterValue: string): string {
  return courseResultsUrl.replace(/([?&]ARGUMENTS=)([^&]*)/, (_match, prefix: string, args: string) => {
    const parts = args.split(',');
    while (parts.length < 3) parts.push('');
    parts[2] = `-N${semesterValue}`;
    return prefix + parts.join(',');
  });
}

/**
 * Woher die Modultabelle stammt — die beiden CampusNet-Seiten haben
 * unterschiedliche Spaltenordnungen (am Live-System verifiziert):
 *
 *   'student' (STUDENT_RESULT / Leistungsübersicht):
 *     [Code, Name, (leer), Credits, Note, Status-Bild]
 *   'course'  (COURSERESULTS / Semester-Kursnoten):
 *     [Code, Name, Note, Credits, Status-Text, Details, (leer)]
 */
export type ModuleSource = 'student' | 'course';

/** Echte Modulzeilen haben einen Modulcode in Spalte 1 (z. B. "W3BW_MK701").
 *  Programm-, Gruppen- und Summenzeilen ("ZZZ_…", "Module", "Summe …") nicht. */
const MODULE_CODE_RE = /^[A-Za-z0-9]+(?:[._-]\w+)*$/;

function isPassImage(cell: Element | undefined): boolean {
  return /pass\.gif|alt="?Bestanden/i.test(cell?.innerHTML ?? '');
}

export function parseModules(html: string, source: ModuleSource, endpoint = DUALIS_ENDPOINT): DualisModule[] {
  const doc = parseHtml(html);
  const modules: DualisModule[] = [];

  for (const row of Array.from(doc.querySelectorAll('tbody tr'))) {
    // Zwischenüberschriften/Programm-/Gruppenzeilen (tr class="subhead level0x").
    if (/subhead|tbsubhead|level\d/i.test(row.getAttribute('class') ?? '')) continue;

    const cells = Array.from(row.children).filter((cell) => cell.tagName.toLowerCase() === 'td');
    if (cells.length < 5) continue;

    // Nur echte Module: Spalte 1 muss ein Modulcode sein (kein Programm-/Summenname).
    const id = elementText(cells[0]);
    if (!MODULE_CODE_RE.test(id) || /^(?:Semester-GPA|Summe|Gesamt|Nr)$/i.test(id)) continue;

    const name = elementText(cells[1]);
    let grade: string;
    let credits: string;
    let passed: boolean;
    if (source === 'student') {
      credits = elementText(cells[3]);
      grade = elementText(cells[4]);
      passed = isPassImage(cells[5]);
    } else {
      grade = elementText(cells[2]);
      credits = elementText(cells[3]);
      passed = elementText(cells[4]).toLowerCase() === 'bestanden';
    }

    modules.push({
      id,
      name,
      grade: grade === 'noch nicht gesetzt' ? '' : grade,
      credits,
      passed,
      detailsUrl: extractDetailsUrl(row, endpoint),
    });
  }

  return modules;
}

export function parseSemester(html: string, name: string, endpoint = DUALIS_ENDPOINT): DualisSemester {
  return { name, modules: parseModules(html, 'course', endpoint) };
}

export function parseExams(html: string): DualisExam[] {
  const doc = parseHtml(html);
  const exams: DualisExam[] = [];
  for (const table of Array.from(doc.querySelectorAll('table'))) {
    const headers = Array.from(table.querySelectorAll(':scope > thead > tr:last-child > *, :scope > tbody > tr:first-child > th'), elementText);
    if (headers.some(text => /^(?:Unit-Nr|Unit-Name|Aktive Teilnahme|Veranstaltung)/i.test(text))) continue;
    const gradeIndex = headers.findIndex(text => /^(?:Note|Teilnote|Grade)$/i.test(text));
    const scoreIndex = headers.findIndex(text => /^(?:Punkte|Points)\b/i.test(text));
    const maximumIndex = headers.findIndex(text => /^(?:Max(?:imal)?\.?\s*Punkte|Punkte möglich|Max\.? Points)$/i.test(text));
    const assessmentIndex = headers.findIndex(text => /^Bewertung$/i.test(text));
    let attempt = '';
    let moduleName = '';
    let hasParentExam = false;
    for (const row of Array.from(table.querySelectorAll(':scope > tbody > tr'))) {
      if (row.querySelector('table')) continue;
      const level01 = row.matches('.level01') ? row : row.querySelector('.level01');
      if (level01) {
        hasParentExam = false;
        attempt = elementText(level01);
        moduleName = '';
        continue;
      }

      const level02 = row.matches('.level02') ? row : row.querySelector('.level02');
      if (level02) {
        hasParentExam = false;
        moduleName = elementText(level02);
        continue;
      }

      if (row.matches('.subhead, .tbsubhead')) continue;
      const cells = Array.from(row.children).filter(cell => cell.matches('td'));
      const marked = cells.filter(cell => cell.matches('.tbdata'));
      const data = marked.length >= 4 ? marked : cells;
      if (data.length < 4) continue;

      const semester = elementText(data[0]);
      const name = elementText(data[1]);
      if (!name || /^(?:Gesamt|Summe)\b/i.test(semester)) continue;
      // CampusNet merges the first two header columns in the semester cell.
      const column = (index: number) => elementText(cells.find(cell => {
        index -= (cell as HTMLTableCellElement).colSpan;
        return index < 0;
      }));
      const points = scoreIndex >= 0 ? column(scoreIndex) : '';
      const grade = gradeIndex >= 0 ? column(gradeIndex)
        : assessmentIndex >= 0 ? column(assessmentIndex) : elementText(data[3]);
      // Strukturelle Teilmodul-Zeilen (Modulcode in Spalte 1, keine Note) auslassen —
      // sichtbar bleiben nur echte Prüfungsleistungen mit Note/Punkten.
      if ((!grade || /^[-–—]$/.test(grade)) && !points) {
        if (/^[\w-]+[._]\w+$/.test(elementText(data[0])) && elementText(data[1])) moduleName = elementText(data[1]);
        continue;
      }
      if (!points && !marked.length && !row.matches('.tbdata') &&
          !/^(?:\d|bestanden|nicht bestanden|[+−-]|m\.?e\.?)/i.test(grade)) continue;

      // The same Bewertung column contains both the exam grade and points
      // underneath it. A small score (e.g. 3 points) is not a German grade.
      const component = gradeIndex < 0 && (scoreIndex >= 0 || /\d+\s*(?:Pkt|Punkte)\b/i.test(name) ||
        (hasParentExam && !semester && !elementText(data[2]) && !/\d\s*%/.test(name)));
      const score = points || (component ? grade : '');
      const maximum = maximumIndex >= 0 ? column(maximumIndex)
        : name.match(/(?:\(\s*|_)(\d+(?:[.,]\d+)?)\s*(?:Pkt\.?|Punkte)\s*\)?$/i)?.[1];
      if (semester && !component) hasParentExam = true;
      exams.push({
        semester,
        name,
        moduleName,
        attempt,
        grade: component ? '' : grade,
        ...(score ? { points: score } : {}),
        ...(score && maximum ? { maxPoints: maximum } : {}),
      });
    }
  }

  return exams;
}

export function isInvalidDualisLogin(html: string): boolean {
  const text = cleanText(html).replace(/\s+/g, ' ');
  return /(?:Benutzername|Passwort|Kennwort|Zugangsdaten)[^.!?]{0,90}(?:falsch|ungültig|nicht korrekt)|(?:falsch(?:er|es|e)?|ungültig(?:er|es|e)?)\s+(?:Benutzername|Passwort|Kennwort|Zugangsdaten)|Invalid (?:user(?:name)?|password|credentials)|Incorrect (?:user(?:name)?|password)/iu.test(text);
}

export function isTimeoutOrAccessDenied(html: string): boolean {
  const text = cleanText(html).toLowerCase();
  const doc = parseHtml(html);
  return (
    text.includes('session') && text.includes('abgelaufen') ||
    text.includes('access denied') ||
    text.includes('zugriff verweigert') ||
    text.includes('cn_loginform') ||
    Boolean(doc.querySelector('form input[name="usrname"]') && doc.querySelector('form input[name="pass"]'))
  );
}

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function hrefByClass(doc: Document, className: string, endpoint: string): string | undefined {
  const href = doc.querySelector(`.${className}`)?.getAttribute('href');
  return href ? absoluteUrl(href, endpoint) : undefined;
}

function hrefByProgram(doc: Document, programName: string, endpoint: string): string | undefined {
  const link = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href]')).find((anchor) => {
    try {
      return new URL(anchor.href, endpoint).searchParams.get('PRGNAME')?.toUpperCase() === programName;
    } catch {
      return false;
    }
  });
  const href = link?.getAttribute('href');
  return href ? absoluteUrl(href, endpoint) : undefined;
}

function hrefById(doc: Document, id: string, endpoint: string): string | undefined {
  const href = doc.getElementById(id)?.getAttribute('href');
  return href ? absoluteUrl(href, endpoint) : undefined;
}

function absoluteUrl(pathOrUrl: string, endpoint: string): string {
  return new URL(pathOrUrl, endpoint).toString();
}

function cleanText(value: string | null | undefined): string {
  return decodeHtml(value ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Sichtbarer Text einer Zelle. Dualis bettet in Ergebnis-Zellen Inline-Skripte
 * ein ("<script><!-- var PopupLink=\u2026 //--></script>") \u2014 deren Quelltext geh\u00f6rt
 * zu textContent und w\u00fcrde sonst im Modulnamen landen.
 */
function elementText(element: Element | null | undefined): string {
  if (!element) return '';
  const clone = element.cloneNode(true) as Element;
  clone.querySelectorAll('script, style').forEach((node) => node.remove());
  return cleanText(clone.textContent);
}

function decodeHtml(value: string): string {
  const textarea = document.createElement('textarea');
  textarea.innerHTML = value;
  return textarea.value;
}

function parseNumber(value: string | undefined): number | null {
  if (!value) return null;
  const normalized = value.replace(',', '.').replace(/[^\d.-]/g, '');
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function extractDetailsUrl(row: Element, endpoint: string): string | undefined {
  // CampusNet can put the popup on the module name, in a script or in the action column.
  // Read literal links only. Never execute the page's handlers or send cookies off-site.
  const candidates: string[] = [];
  for (const node of [row, ...row.querySelectorAll('[href], [onclick], script, [data-href], [data-url]')]) {
    for (const value of [node.getAttribute('onclick'), node.getAttribute('href'),
      node.getAttribute('data-href'), node.getAttribute('data-url'), node.matches('script') && node.textContent]) {
      if (!value) continue;
      const source = decodeHtml(value).replace(/\\(['"/])/g, '$1');
      for (const match of source.matchAll(/(?:dl_popup|window\.open)\s*\(\s*['"]([^'"]+)['"]/gi)) {
        candidates.unshift(match[1]);
      }
      if (node.matches('script')) {
        for (const match of source.matchAll(/['"]([^'"]*mgrqispi\.dll\?[^'"]+)['"]/gi)) candidates.push(match[1]);
      } else candidates.push(source);
    }
  }
  for (const value of candidates) {
    try {
      const url = new URL(value, endpoint + '/scripts/');
      const program = url.searchParams.get('PRGNAME') ?? '';
      if (url.origin === new URL(endpoint).origin && !url.username && !url.password &&
          /^\/scripts\/mgrqispi\.dll$/i.test(url.pathname) &&
          /(?:DETAIL|RESULT|EXAM|GRADE|LEISTUNG)/i.test(program) &&
          !/^(?:STUDENT_RESULT|COURSERESULTS)$/i.test(program)) return url.href;
    } catch { /* Ignore invalid links and try the remaining candidates. */ }
  }
  return undefined;
}
