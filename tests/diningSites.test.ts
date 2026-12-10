import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DhbwMensaClient, type DhbwMensaMeal, type DhbwMensaResponse } from '../src/dhbwApi/mensa';
import { loadDiningSnapshot, mapApiDiningResponse } from '../src/mensa/loadDining';
import { DINING_SITE_PROFILES, diningProfileForSite } from '../src/mensa/sites';
import { configuredSiteCodes } from '../src/dhbw/siteConfiguration';
import { parseStwHeidelbergPlan } from '../src/mensa/stwHeidelberg';
import { MensaSection } from '../src/ui/MensaSection';

const meal = (id: number, name: string, overrides: Partial<DhbwMensaMeal> = {}): DhbwMensaMeal => ({
  id,
  name,
  site: 'TEST',
  type: 'main',
  priceStudent: 2.99,
  priceEmployee: 5.99,
  priceGuest: 6.49,
  co2Portion: null,
  co2100g: null,
  image: null,
  allergens: [],
  additives: [],
  ...overrides,
});

function response(
  facilityId: number,
  site: string,
  name: string,
  menuOverrides: Partial<DhbwMensaResponse['menus'][number]> = {},
): DhbwMensaResponse {
  return {
    lastUpdate: '2026-08-10T13:30:00.000Z',
    mensaInfo: {
      id: facilityId,
      site,
      name,
      sitePriority: null,
      active: true,
      address: 'API-Adresse',
      openingHours: '11:30–14:00',
      infoUrl: 'https://example.test/info',
      menuUrl: 'https://example.test/menu',
      supportsUtilization: false,
    },
    menus: [{
      id: facilityId * 100,
      site,
      date: '2026-08-09T22:00:00.000Z',
      closed: false,
      starters: [],
      mainCourses: [meal(1, `${name} Gericht`)],
      sideOrders: [],
      desserts: [],
      ...menuOverrides,
    }],
  };
}

describe('standortseparierte Mensa-Profile', () => {
  it('registriert jeden DHBW-Standort genau einmal', () => {
    // Aus der Standortkonfiguration abgeleitet: Ein neuer DHBW-Standort ohne
    // Essensprofil faellt damit auf, statt in einem Literal unbemerkt zu fehlen.
    const missing = configuredSiteCodes().filter((code) => !(code in DINING_SITE_PROFILES));
    expect(missing).toEqual([]);
    const extra = Object.keys(DINING_SITE_PROFILES).filter((code) => !configuredSiteCodes().includes(code));
    expect(extra).toEqual([]);
    expect(Object.entries(DINING_SITE_PROFILES).every(([code, profile]) => code === profile.site)).toBe(true);
  });

  it('haelt Standort-Sonderfaelle im Profil statt im gemeinsamen Code', () => {
    expect(diningProfileForSite('KA').partialWithoutMain).toBe(true);
    expect(diningProfileForSite('KA').partnersLabel).toBe('Weitere Mensen');
    expect(diningProfileForSite('CAS').venuePicker).toBe('hidden');
    expect(diningProfileForSite('RV').partialWithoutMain).toBeUndefined();
  });

  it('belegt zeitlich begrenzte Angaben mit Quelle und Pruefdatum', () => {
    const periods = Object.values(DINING_SITE_PROFILES)
      .flatMap((profile) => profile.facilities.flatMap((facility) => facility.specialPeriods ?? []));
    expect(periods.length).toBeGreaterThan(0);
    expect(periods.every((period) => period.from <= period.to)).toBe(true);
    const documented = periods.filter((period) => period.source && period.checkedAt);
    expect(documented.length).toBeGreaterThan(0);
    expect(documented.every((period) => /^\d{4}-\d{2}-\d{2}$/.test(period.checkedAt ?? ''))).toBe(true);
  });

  it('modelliert Bad Mergentheim ohne API-Abruf als neun Partner mit dauerhaften Links', async () => {
    const getJson = vi.fn(async () => { throw new Error('darf nicht aufgerufen werden'); });
    const snapshot = await loadDiningSnapshot(
      diningProfileForSite('MGH'),
      new DhbwMensaClient({ getJson }),
    );
    expect(getJson).not.toHaveBeenCalled();
    expect(snapshot.presentation).toBe('partner-list');
    expect(snapshot.partners).toHaveLength(9);
    expect(snapshot.voucher).toMatchObject({ price: 2.7, value: 5.4 });
    // Jeder Partner braucht mindestens ein Ziel; ein Speiseplanlink nur dann,
    // wenn das Restaurant selbst einen veroeffentlicht.
    expect(snapshot.partners.every((partner) => Boolean(partner.infoUrl || partner.menuUrl || partner.address))).toBe(true);
    expect(snapshot.partners.some((partner) => Boolean(partner.menuUrl))).toBe(true);
  });

  it('erkennt den Karlsruher Schließtext als Status statt als Beilage', () => {
    const api = response(12, 'KA', 'Mensa Erzbergerstraße', {
      mainCourses: [],
      sideOrders: [meal(2, 'Vom 17.08. - 11.09.2026 GESCHLOSSEN')],
    });
    const snapshot = mapApiDiningResponse(diningProfileForSite('KA'), [api]);
    expect(snapshot.facilities[0].days['2026-08-10']).toMatchObject({ status: 'closed', meals: [] });
  });

  it('hält Mannheimer Einrichtungen und Gerichte getrennt', () => {
    const snapshot = mapApiDiningResponse(diningProfileForSite('MA'), [
      response(5, 'MA', 'Mensaria Metropol'),
      response(6, 'MA', 'Mensaria Wohlgelegen'),
      response(7, 'MA', 'Speisenausgabe Eppelheim', { mainCourses: [] }),
    ]);
    expect(snapshot.facilities.map((facility) => facility.id)).toEqual(['ma-metropol', 'ma-wohlgelegen', 'ma-eppelheim']);
    expect(snapshot.facilities[0].days['2026-08-10'].meals[0].facilityId).toBe('ma-metropol');
    expect(snapshot.facilities[1].days['2026-08-10'].meals[0].facilityId).toBe('ma-wohlgelegen');
  });

  it('dedupliziert Stuttgart lokal, ohne die globale Abbildung zu verändern', () => {
    const duplicate = meal(2, 'Pommes frites', { priceStudent: 1.2 });
    const api = response(8, 'STG', 'Mensa Central', { sideOrders: [duplicate, { ...duplicate, id: 3 }] });
    const day = mapApiDiningResponse(diningProfileForSite('STG'), [api]).facilities[0].days['2026-08-10'];
    expect(day.meals.filter((item) => item.title === 'Pommes frites')).toHaveLength(1);
  });

  it('behandelt Horber Marker und Preisrollen standortspezifisch', () => {
    const api = response(9, 'HORB', 'Mensa Horb', {
      mainCourses: [meal(3, 'Mittagessen', { additives: ['Ei', 'La', 'GlW'] })],
    });
    const item = mapApiDiningResponse(diningProfileForSite('HORB'), [api]).facilities[0].days['2026-08-10'].meals[0];
    expect(item.category).toBe('Mittagsangebot');
    expect(item.allergens).toEqual(['Ei', 'La', 'GlW']);
    expect(item.prices).toEqual({ student: 2.99 });
  });

  it('akzeptiert den erwarteten CAS-zu-HN-Alias und behält den CAS-Kontext', () => {
    const snapshot = mapApiDiningResponse(diningProfileForSite('CAS'), [response(4, 'HN', 'Mensa am Bildungscampus')]);
    expect(snapshot.site).toBe('CAS');
    expect(snapshot.facilities[0].sourceId).toBe(4);
    expect(snapshot.facilities[0].days['2026-08-10'].meals[0].category).toBe('Tagesangebot');
  });

  it('kodiert den Umlaut im Lörracher API-Pfad', async () => {
    const urls: string[] = [];
    const client = new DhbwMensaClient({
      baseUrl: 'https://example.test',
      getJson: async (url) => {
        urls.push(url);
        return response(3, 'LÖR', 'Mensa Lörrach');
      },
    });
    await client.fetchResponse('LÖR');
    expect(urls).toEqual(['https://example.test/mensa/L%C3%96R']);
  });
});

describe('kompakte Mensa-Darstellung', () => {
  it('zeigt Ravensburg ohne redundanten Standortkopf, Adresse und externen Speiseplan', () => {
    const profile = diningProfileForSite('RV');
    const snapshot = mapApiDiningResponse(profile, [response(11, 'RV', 'Mensa Ravensburg')]);
    const html = renderToStaticMarkup(createElement(MensaSection, {
      profile,
      snapshot,
      status: 'ready',
      error: null,
      selectedDay: '2026-08-10',
    }));

    expect(html).toContain('Mensa Ravensburg');
    expect(html).toContain('Mensa Ravensburg Gericht');
    expect(html).not.toContain('mensa__dietlegend');
    expect(html).toContain('>11:30–13:30<');
    expect(html).not.toContain('Mittagessen 11:30–13:30');
    expect(html).not.toContain('Essen in Ravensburg');
    expect(html).not.toContain('Seezeit Studierendenwerk Bodensee');
    expect(html).not.toContain('Marienplatz 2');
    expect(html).not.toContain('mensa-ravensburg/');
  });

  it('verwendet nur Icons für Angaben am Gericht und erklärt sie in der Tageslegende', () => {
    const profile = diningProfileForSite('RV');
    const snapshot = mapApiDiningResponse(profile, [response(11, 'RV', 'Mensa Ravensburg', {
      mainCourses: [
        meal(1, 'Gemüsecurry', { diet: ['Vegan'], tags: ['Regional'] }),
        meal(2, 'Käsespätzle', { labels: ['Vegetarisch', 'Vegetarian'] }),
        meal(3, 'Vegane Tagessuppe ohne Datenkennzeichnung'),
        meal(4, 'Tagesmenü', { diet: ['Vegetarisch', 'Fisch / Meeresfrüchte'] }),
        meal(5, 'Kombinationsangebot', {
          diet: ['Schwein', 'Schweinefleisch', 'Rind', 'Rind/Kalb', 'Geflügel', 'Fisch', 'Lamm', 'Wild', 'Tierisch'],
          tags: ['Bessere Tierhaltung', 'Wechselnde Zutaten'],
        }),
      ],
    })]);
    const html = renderToStaticMarkup(createElement(MensaSection, {
      profile,
      snapshot,
      status: 'ready',
      error: null,
      selectedDay: '2026-08-10',
    }));
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    const rows = Array.from(body.querySelectorAll('.mensa__item'));
    const [vegan, vegetarian, unlabelled, mixed, other] = rows;
    const icons = (row: Element) => Array.from(row.querySelectorAll('.mensa__meal svg[role=img]'),
      (icon) => icon.getAttribute('aria-label'));

    expect(icons(vegan)).toEqual(['Vegan', 'Regional']);
    expect(vegan.querySelector('.mensa__meal')?.textContent?.trim()).toBe('Gemüsecurry');
    expect(icons(vegetarian)).toEqual(['Vegetarisch']);
    expect(icons(unlabelled)).toEqual([]);
    expect(icons(mixed)).toEqual(['Fisch / Meeresfrüchte', 'Mehrdeutige Angaben']);
    expect(mixed.querySelector('details')?.textContent).toContain('Vegetarisch, Fisch / Meeresfrüchte');
    expect(icons(other)).toEqual([
      'Schwein', 'Rind / Kalb', 'Geflügel', 'Lamm', 'Wild', 'Fisch / Meeresfrüchte', 'Tierisch',
      'Bessere Tierhaltung', 'Weitere Kennzeichnung',
    ]);
    expect(other.querySelector('details')?.textContent).toContain('Wechselnde Zutaten');
    expect(body.querySelector('.mensa__tag')).toBeNull();

    const legend = Array.from(body.querySelectorAll('.mensa__dietlegend li'), (item) => item.textContent);
    expect(new Set(legend)).toEqual(new Set(rows.flatMap(icons)));
    expect(legend).toHaveLength(new Set(legend).size);
  });

  it('zeigt Bad Mergentheim kompakt mit dauerhaften Partner-Speiseplanlinks', async () => {
    const profile = diningProfileForSite('MGH');
    const snapshot = await loadDiningSnapshot(profile);
    const html = renderToStaticMarkup(createElement(MensaSection, {
      profile,
      snapshot,
      status: 'ready',
      error: null,
      selectedDay: '2026-08-10',
    }));

    expect(html).toContain('Essensmarke: 2,70');
    expect(html).toContain('Kidano Restaurant');
    expect(html).toContain('pomodoro-e-basilico.eatbu.com');
    // Die acht Studierendenwerk-PDFs sind eine einzige Platzhalterdatei
    // („Derzeit kein Speiseplan vorhanden!"), also kein Speiseplanlink.
    expect(html).not.toContain('sp-mgh-');
    expect(html).toContain('veröffentlicht das Studierendenwerk derzeit nicht');
    expect(html).not.toContain('Partnerrestaurants');
  });

  it('führt den Heidenheimer Pausenverkauf eingeklappt statt als Mensa-Tab', () => {
    const profile = diningProfileForSite('HDH');
    const snapshot = mapApiDiningResponse(profile, [response(13, 'HDH', 'Mensa DHBW Heidenheim')]);
    const html = renderToStaticMarkup(createElement(MensaSection, {
      profile,
      snapshot,
      status: 'ready',
      error: null,
      selectedDay: '2026-08-10',
    }));

    expect(html).toContain('<summary>Weitere Angebote am Campus</summary>');
    expect(html).toContain('Pausenverkauf Wilhelmstraße');
    expect(html).not.toContain('mensa__tabs');
    expect(html).not.toContain('Für diese Einrichtung gibt es keinen tagesbezogenen Mittagsspeiseplan.');
  });

  it('bietet offizielle Infos nur als Fallback bei einem Abruffehler an', () => {
    const profile = diningProfileForSite('RV');
    const html = renderToStaticMarkup(createElement(MensaSection, {
      profile,
      snapshot: null,
      status: 'error',
      error: 'Netzwerkfehler',
      selectedDay: '2026-08-10',
    }));

    expect(html).toContain('Speiseplan nicht erreichbar');
    expect(html).toContain('Offizielle Infos');
    expect(html).toContain(profile.officialInfoUrl);
  });
});

describe('Studierendenwerk-Heidelberg-Adapter', () => {
  it('erhält Ausgaben, Schließstatus, Kennzeichnung und Gewichtspreise', () => {
    const html = `<script>window.mensaData = ${JSON.stringify({
      'Mensa Bildungscampus Heilbronn': {
        '10.08.2026': { tag: 'Montag', geschlossen: true },
        '11.08.2026': {
          tag: 'Dienstag',
          geschlossen: false,
          linien: [{
            ausgabe: 'Vegan',
            gerichte: [{ text: 'Mie Nudeln', text_en: 'Mie noodles', studi: '0.99', bed: '1.35', gast: '2.00', prodart: '230' }],
          }, {
            ausgabe: 'Tierisch',
            gerichte: [{ text: 'Tagesgericht' }],
          }],
        },
      },
    })};\n</script>`;
    const plan = parseStwHeidelbergPlan(html, 'Mensa Bildungscampus Heilbronn', 'hn-bildungscampus');
    expect(plan['2026-08-10']).toMatchObject({ status: 'closed', meals: [] });
    expect(plan['2026-08-11'].meals[0]).toMatchObject({
      category: 'Vegan',
      dietaryLabels: ['Vegan'],
      priceUnit: 'per-100g',
      prices: { student: 0.99, employee: 1.35, guest: 2 },
    });
    expect(plan['2026-08-11'].meals[1].dietaryLabels).toEqual(['Tierisch']);
  });
});
