import { describe, expect, it } from 'vitest';
import { buildPushPreview, normalizePushText, PUSH_TEASER_LIMIT, pushTextLength } from '../src/feed/shared/pushPreview';

const author = { name: 'Feed-Testprofil' };
const draft = { kind: 'text', title: '', text: 'Heute ist Spieleabend.' } as const;

describe('Push-Vorschau für Feed-Beiträge', () => {
  it('übernimmt einen eigenen Teaser bei genau 40 Zeichen vollständig', () => {
    const teaser = 'ä'.repeat(38) + '👍👍';
    expect(pushTextLength(teaser)).toBe(PUSH_TEASER_LIMIT);
    expect(buildPushPreview(author, draft, teaser)).toEqual({ title: author.name, body: teaser });
  });

  it('verwendet kurze Originaltexte und ersetzt zu lange Texte durch einen ganzen Satz', () => {
    expect(buildPushPreview(author, draft).body).toBe(draft.text);
    expect(buildPushPreview(author, { ...draft, text: 'a'.repeat(41) }).body).toBe('Neuer Beitrag im Campus-Feed');
    expect(buildPushPreview(author, { ...draft, kind: 'event', title: 'Spieleabend' }).body).toBe('Spieleabend');
    expect(buildPushPreview(author, { ...draft, kind: 'event', title: 'b'.repeat(41), text: 'a'.repeat(41) }).body)
      .toBe('Neuer Termin im Campus-Feed');
  });

  it('setzt bei langen Profilnamen einen kurzen Titel ein', () => {
    const name = 'Langer Profilname'.repeat(5);
    expect(buildPushPreview({ name, handle: 'feed_test' }, draft).title).toBe('@feed_test');
    expect(buildPushPreview({ name }, draft).title).toBe('Campus-Feed');
  });

  it('verwendet im Teaser eine zusammenhängende Zeile', () => {
    expect(normalizePushText('  Heute\n\tist  Spieleabend. ')).toBe(draft.text);
  });
});
