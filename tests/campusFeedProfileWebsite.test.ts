import { describe, expect, it } from 'vitest';
import { normalizeProfileWebsite } from '../src/feed/presentation';

describe('Website im Feed-Profil', () => {
  it('ergänzt HTTPS bei einer Domain oder einem Link ohne Schema', () => {
    expect(normalizeProfileWebsite(' dhbw.de ')).toBe('https://dhbw.de/');
    expect(normalizeProfileWebsite('dhbw.de/kontakt?auswahl=1')).toBe('https://dhbw.de/kontakt?auswahl=1');
    expect(normalizeProfileWebsite('//dhbw.de')).toBe('https://dhbw.de/');
  });

  it('erhält einen ausdrücklich eingegebenen Weblink und lässt das Feld optional', () => {
    expect(normalizeProfileWebsite('http://dhbw.de/kontakt')).toBe('http://dhbw.de/kontakt');
    expect(normalizeProfileWebsite('  ')).toBe('');
  });

  it('lehnt ungültige und fremde Protokolle ab', () => {
    expect(normalizeProfileWebsite('ftp://dhbw.de')).toBeNull();
    expect(normalizeProfileWebsite('javascript:alert(1)')).toBeNull();
    expect(normalizeProfileWebsite('https://person:pass@dhbw.de')).toBeNull();
    expect(normalizeProfileWebsite('keine adresse')).toBeNull();
  });
});
