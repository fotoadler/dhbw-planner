import { describe, expect, it } from 'vitest';
import {
  extractAccessToken,
  extractRedirectUrl,
  extractRefreshUrl,
  parseExams,
  parseMainPageUrls,
  parseModules,
  parseSemesterOptions,
  parseStudySummary,
  replaceAccessToken,
  withSemesterArgument,
} from '../src/dualis/parser';

const MAIN_PAGE = `
<html><body>
  <a class="link000307" href="/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=COURSERESULTS&ARGUMENTS=-N111111111111111">Kurse</a>
  <a class="link000310" href="/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=STUDENT_RESULT&ARGUMENTS=-N111111111111111">Pruefungen</a>
  <a class="link000031" href="/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=SCHEDULE&ARGUMENTS=-N111111111111111">Plan</a>
  <a id="logoutButton" href="/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=LOGOUT&ARGUMENTS=-N111111111111111">Logout</a>
</body></html>`;

const MAIN_PAGE_WITHOUT_MENU_CLASSES = `
<html><body>
  <nav>
    <a href="/scripts/mgrqispi.dll?APPNAME=CampusNet&amp;PRGNAME=COURSERESULTS&amp;ARGUMENTS=-N111111111111111">Kurse</a>
    <a href="/scripts/mgrqispi.dll?APPNAME=CampusNet&amp;PRGNAME=STUDENT_RESULT&amp;ARGUMENTS=-N111111111111111">Pruefungen</a>
    <a href="/scripts/mgrqispi.dll?APPNAME=CampusNet&amp;PRGNAME=SCHEDULE&amp;ARGUMENTS=-N111111111111111">Plan</a>
    <a href="/scripts/mgrqispi.dll?APPNAME=CampusNet&amp;PRGNAME=LOGOUT&amp;ARGUMENTS=-N111111111111111">Logout</a>
  </nav>
</body></html>`;

const STUDY_RESULTS = `
<html><body>
  <table><tbody>
    <tr><td>irrelevant</td><td></td><td></td></tr>
    <tr><td>Summe</td><td></td><td>82,5</td></tr>
    <tr><td>Benotete Credits: 210,0</td><td></td><td></td></tr>
  </tbody></table>
  <table><tbody>
    <tr><th>GPA gesamt</th><th>2,1</th></tr>
    <tr><th>GPA Hauptmodule</th><th>1,9</th></tr>
  </tbody></table>
  <table><tbody>
    <tr class="subhead level00">
      <td colspan="2">ZZZ_RV-W Informatik WI Muster_bis2025</td>
      <td></td><td></td><td></td><td></td>
    </tr>
    <tr class="subhead level01">
      <td colspan="2">Module</td>
      <td></td><td></td><td></td><td></td>
    </tr>
    <tr>
      <td class="tbdata">T3INF1001</td>
      <td class="tbdata"><a href="#x">Programmieren</a><script><!-- var PopupLink=document.getElementById('result_id_391944101827516');PopupLink.href='#391944101827516'; //--></script></td>
      <td class="tbdata">&nbsp;</td>
      <td class="tbdata">  5,0</td>
      <td class="tbdata">1,7</td>
      <td class="tbdata"><img src="/img/individual/pass.gif" alt="Bestanden" title="Bestanden" /></td>
    </tr>
    <tr>
      <td class="tbdata">T3INF1002</td>
      <td class="tbdata">Datenbanken</td>
      <td class="tbdata">&nbsp;</td>
      <td class="tbdata">  5,0</td>
      <td class="tbdata">&nbsp;</td>
      <td class="tbdata"><img src="/img/individual/open.gif" alt="Offen" title="Offen" /></td>
    </tr>
    <tr>
      <td class="tbdata">Summe Schlüsselqualifikationen</td>
      <td class="tbdata"></td>
      <td class="tbdata">&nbsp;</td>
      <td class="tbdata">  5,0</td>
      <td class="tbdata">&nbsp;</td>
      <td class="tbdata"></td>
    </tr>
  </tbody></table>
</body></html>`;

const COURSE_RESULTS = `
<html><body>
  <select id="semester" name="semester" onchange="reloadpage.createUrlAndReload('/scripts/mgrqispi.dll','CampusNet','COURSERESULTS','123456789876543','000307','-N'+this.value);">
    <option value="20241">1. Semester</option>
    <option value="20242">2. Semester</option>
  </select>
  <table><tbody>
    <tr>
      <td>T3INF1001</td>
      <td>Programmieren</td>
      <td>1,7</td>
      <td>5,0</td>
      <td>bestanden</td>
      <td><button onclick='dl_popUp("/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=DETAILS&ARGUMENTS=-N111111111111111")'>Details</button></td>
    </tr>
  </tbody></table>
</body></html>`;

const MODULE_DETAILS = `
<html><body>
  <table><tbody>
    <tr><td class="level01">1. Versuch</td></tr>
    <tr><td class="level02">Programmieren</td></tr>
    <tr>
      <td class="tbdata">2024/25</td>
      <td class="tbdata">Klausur</td>
      <td class="tbdata">schriftlich</td>
      <td class="tbdata">1,7</td>
    </tr>
    <tr>
      <td class="tbdata">T3INF1001.1</td>
      <td class="tbdata">Programmieren Grundlagen</td>
      <td class="tbdata"></td>
      <td class="tbdata">&nbsp;</td>
    </tr>
  </tbody></table>
</body></html>`;

describe('Dualis parser', () => {
  it('liest Token und ersetzt alte Token in URLs', () => {
    const url = 'https://dualis.dhbw.de/scripts/mgrqispi.dll?ARGUMENTS=-N123456789012345';
    expect(extractAccessToken(url)).toBe('123456789012345');
    expect(replaceAccessToken(url, '999999999999999')).toContain('ARGUMENTS=-N999999999999999');
  });

  it('liest Refresh- und HTML-Redirects absolut', () => {
    expect(extractRefreshUrl('0; URL=/scripts/mgrqispi.dll?foo=1')).toBe(
      'https://dualis.dhbw.de/scripts/mgrqispi.dll?foo=1',
    );
    expect(extractRedirectUrl(`<meta http-equiv="refresh" content="0;url=/scripts/start">`)).toBe(
      'https://dualis.dhbw.de/scripts/start',
    );
  });

  it('liest umgekehrte Meta-Attribute, HTML-Entities und relative Weiterleitungen', () => {
    expect(extractRedirectUrl('<META content="0; URL=next?x=1&amp;y=2" HTTP-EQUIV="Refresh">', 'https://dualis.dhbw.de/scripts/start')).toBe('https://dualis.dhbw.de/scripts/next?x=1&y=2');
    expect(extractRedirectUrl('<script>window.location = "/scripts/menu";</script>')).toBe('https://dualis.dhbw.de/scripts/menu');
  });

  it('extrahiert die wichtigen Hauptseiten-URLs', () => {
    const urls = parseMainPageUrls(MAIN_PAGE);
    expect(urls.courseResults).toContain('COURSERESULTS');
    expect(urls.studentResults).toContain('STUDENT_RESULT');
    expect(urls.monthlySchedule).toContain('SCHEDULE');
    expect(urls.logout).toContain('LOGOUT');
  });

  it('findet Menüeinträge auch ohne die desktop-spezifischen CSS-Klassen', () => {
    const urls = parseMainPageUrls(MAIN_PAGE_WITHOUT_MENU_CLASSES);
    expect(urls.courseResults).toContain('COURSERESULTS');
    expect(urls.studentResults).toContain('STUDENT_RESULT');
    expect(urls.monthlySchedule).toContain('SCHEDULE');
    expect(urls.logout).toContain('LOGOUT');
  });

  it('liest Notenübersicht und Credits', () => {
    expect(parseStudySummary(STUDY_RESULTS)).toEqual({
      gpaTotal: 2.1,
      gpaMainModules: 1.9,
      creditsGained: 82.5,
      creditsTotal: 210,
    });
  });

  it('liest Module aus der Leistungsübersicht (student-Layout) und filtert Nicht-Module', () => {
    const modules = parseModules(STUDY_RESULTS, 'student');
    // ZZZ-Programmknoten, "Module"-Gruppe und "Summe …" sind keine Module.
    expect(modules).toHaveLength(2);
    expect(modules[0]).toMatchObject({
      id: 'T3INF1001',
      name: 'Programmieren',
      grade: '1,7',
      credits: '5,0',
      passed: true,
    });
    // Offenes Modul: Note leer, Status-Bild ist kein pass.gif → nicht bestanden.
    expect(modules[1]).toMatchObject({ id: 'T3INF1002', grade: '', passed: false });
  });

  it('liest Kursnoten (course-Layout) mit Note in Spalte 3 und Detail-Link', () => {
    const modules = parseModules(COURSE_RESULTS, 'course');
    expect(modules).toHaveLength(1);
    expect(modules[0]).toMatchObject({ id: 'T3INF1001', grade: '1,7', credits: '5,0', passed: true });
    expect(modules[0].detailsUrl).toContain('DETAILS');
  });

  it('liest Semester-Optionen (Name + value)', () => {
    expect(parseSemesterOptions(COURSE_RESULTS)).toEqual([
      { name: '1. Semester', value: '20241' },
      { name: '2. Semester', value: '20242' },
    ]);
  });

  it('setzt den Semesterwert ins dritte ARGUMENTS-Feld (Kommas bleiben unkodiert)', () => {
    const base =
      'https://dualis.dhbw.de/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=COURSERESULTS&ARGUMENTS=-N905692606601518,-N000307,';
    const url = withSemesterArgument(base, '20241');
    expect(url).toBe(
      'https://dualis.dhbw.de/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=COURSERESULTS&ARGUMENTS=-N905692606601518,-N000307,-N20241',
    );
  });

  it('überschreibt ein bereits gesetztes Semesterfeld statt zu duplizieren', () => {
    const base =
      'https://dualis.dhbw.de/scripts/mgrqispi.dll?PRGNAME=COURSERESULTS&ARGUMENTS=-N111,-N000307,-N20241&clino=111';
    expect(withSemesterArgument(base, '20242')).toContain('ARGUMENTS=-N111,-N000307,-N20242&clino=111');
  });

  it('liest Prüfungen aus Moduldetails', () => {
    expect(parseExams(MODULE_DETAILS)).toEqual([
      {
        attempt: '1. Versuch',
        moduleName: 'Programmieren',
        semester: '2024/25',
        name: 'Klausur',
        grade: '1,7',
      },
    ]);
  });
});

it('finds the CampusNet popup in the name cell, but never follows an external target', () => {
  const path = '/scripts/mgrqispi.dll?APPNAME=CampusNet&PRGNAME=EXAMRESULTS&ARGUMENTS=-N111111111111111';
  for (const link of [
    `<a href="${path}">Programmieren</a>`,
    `<a href="#">Programmieren</a><script>PopupLink.onclick = function(){ dl_popUp ( '${path}' ); }</script>`,
    `<a onclick="window.open(&quot;${path}&quot;)">Programmieren</a>`,
  ]) {
    expect(parseModules(STUDY_RESULTS.replace(/<a href="#x">.*?<\/script>/, link), 'student')[0].detailsUrl)
      .toBe('https://dualis.dhbw.de' + path);
  }
  expect(parseModules(COURSE_RESULTS.replace(/\/scripts\//g, 'https://example.org/scripts/'), 'course')[0].detailsUrl)
    .toBeUndefined();
});

it('keeps two subjects with identically named exams distinct', () => {
  const rows = ['Statistik', 'Mathematik'].map((subject, i) =>
    `<tr class="level02"><td colspan="4">${subject}</td></tr>
     <tr class="tbdata"><td>WS</td><td>Klausur</td><td></td><td>${i+1},3</td></tr>`).join('');
  expect(parseExams('<table>' + rows + '</table>').map(e => [e.moduleName, e.name, e.grade]))
    .toEqual([['Statistik', 'Klausur', '1,3'], ['Mathematik', 'Klausur', '2,3']]);
});

it('prefers an explicit grade column and never interprets a points column as a grade', () => {
  const table = (extra: boolean) => `<table><thead><tr><th>Semester</th><th>Fach</th><th>Art</th>
    <th>Punkte</th>${extra ? '<th>Note</th>' : ''}</tr></thead>
    <tbody><tr><td>WS</td><td>Mathe</td><td></td><td>3,0</td>${extra ? '<td>1,7</td>' : ''}</tr></tbody></table>`;
  expect(parseExams(table(true))[0].grade).toBe('1,7');
  expect(parseExams(table(false))[0].grade).toBe('');
});

it('uses the labelled main totals even with unrelated tables and optional modules', () => {
  const html = `<table><tr><td>Hinweis 2026</td></tr></table>
    <table><tr><td>Summe Hauptfach</td><td>140,0</td></tr>
      <tr><td>Erforderliche Credits: 210,0</td></tr></table>
    <table><tr><td>Summe Zusatzmodule</td><td>5,0</td></tr></table>
    <table><tr><th>Hauptfach-GPA</th><th>1,8</th></tr><tr><th>Gesamt-GPA</th><th>2,0</th></tr></table>`;
  expect(parseStudySummary(html)).toEqual({ creditsGained: 140, creditsTotal: 210, gpaMainModules: 1.8, gpaTotal: 2 });
});

it('distinguishes a grade from small component scores in the shared Bewertung column', () => {
  const html = `<table><thead><tr><th>Versuch</th><th>Prüfung</th><th>Datum</th><th>Bewertung</th></tr></thead>
    <tbody><tr><td class="level01">Versuch 1</td></tr><tr><td class="level02">Modulabschlussleistungen</td></tr>
    <tr><td>SoSe 2025</td><td>Klausur (100%)</td><td></td><td>3,8</td></tr>
    <tr><td></td><td>Teil A</td><td></td><td>3,0</td></tr>
    <tr><td></td><td>Teil B</td><td></td><td>50</td></tr>
    <tr><td>Gesamt 1</td><td>Summe</td><td></td><td>3,8</td></tr></tbody></table>
    <table><thead><tr><th>Unit-Nr.</th><th>Unit-Name</th><th>Veranstaltung</th><th>Aktive Teilnahme</th></tr></thead>
    <tbody><tr class="tbdata"><td>1</td><td>Fach</td><td></td><td>1</td></tr></tbody></table>`;
  expect(parseExams(html).map(e => [e.name, e.grade])).toEqual([['Klausur (100%)', '3,8'], ['Teil A', ''], ['Teil B', '']]);
});

it('reads the merged semester column and only reports an explicit point maximum', () => {
  const html = `<table><thead><tr><th>Versuch</th><th></th><th>Prüfung</th><th>Datum</th>
    <th>Bewertung</th><th>Extern anerkannt</th><th></th></tr></thead><tbody>
    <tr><td colspan="2">WiSe</td><td>Klausur (100%)</td><td></td><td>2,3</td><td></td><td></td></tr>
    <tr><td colspan="2"></td><td>Teil A (30 Punkte)</td><td></td><td>26,5</td><td></td><td></td></tr>
    <tr><td colspan="2"></td><td>Teil B</td><td></td><td>3,0</td><td></td><td></td></tr>
    </tbody></table>`;
  expect(parseExams(html).map(e => [e.grade, e.points, e.maxPoints])).toEqual([
    ['2,3', undefined, undefined], ['', '26,5', '30'], ['', '3,0', undefined],
  ]);
});
