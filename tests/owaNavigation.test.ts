import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

type OutlookDocument = { window: Window & typeof globalThis & { close: () => void } };
const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
  JSDOM: new (html: string, options: { url: string; runScripts: 'outside-only' }) => OutlookDocument;
};
const script = readFileSync('plugins/capacitor-embedded-mail/assets/owa-navigation.js', 'utf8');
const documents: OutlookDocument[] = [];

function outlook(path = '/owa/#path=/mail', withInboxList = false) {
  const pane = withInboxList ? '<main style="position:absolute"><div class="scrollContainer" style="overflow-y:auto"><button>Nachricht</button></div></main>' : '<main></main>';
  const dom = new JSDOM(`<!doctype html><body>${pane}<nav>
    <button class="o365button" aria-selected="true">E-Mail</button>
    <button class="o365button">Kalender</button>
    <button class="o365button">Kontakte</button>
  </nav></body>`, { url: `https://webmail.dhbw-ravensburg.de${path}`, runScripts: 'outside-only' });
  documents.push(dom);
  const { window } = dom;
  const messages: string[] = [];
  let frame: FrameRequestCallback | undefined;
  window.requestAnimationFrame = callback => { frame = callback; return 1; };
  window.setTimeout = globalThis.setTimeout as typeof window.setTimeout;
  window.clearTimeout = globalThis.clearTimeout as typeof window.clearTimeout;
  window.HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.closest('[hidden]') || !this.isConnected) return new window.DOMRect();
    if (this.matches('nav')) return new window.DOMRect(0, window.innerHeight - 44, window.innerWidth, 44);
    if (this.closest('nav')) return new window.DOMRect(0, window.innerHeight - 44, window.innerWidth / 3, 44);
    if (withInboxList && this.matches('main, .scrollContainer')) return new window.DOMRect(0, 0, window.innerWidth, window.innerHeight - 44);
    return new window.DOMRect(0, 150, 200, 40);
  };
  Object.assign(window, { PlannerOwaNavigation: { postMessage: (message: string) => messages.push(message) } });
  window.eval(script);
  const flush = () => {
    const callback = frame;
    frame = undefined;
    callback?.(0);
  };
  const update = () => {
    window.dispatchEvent(new window.Event('hashchange'));
    flush();
  };
  update();
  const navigation = (window as unknown as { dhbwOwaNavigation?: { select: (area: string) => void } }).dhbwOwaNavigation;
  return { window, messages, update, flush, hasFrame: () => frame !== undefined, navigation, footer: window.document.querySelector('nav')! };
}

afterEach(() => {
  for (const dom of documents.splice(0)) dom.window.close();
  vi.useRealTimers();
});

describe('Outlook section changes', () => {
  it('keeps the selected section through a missing footer and allows another switch mid-load', () => {
    vi.useFakeTimers();
    const { navigation, footer, window, update, messages } = outlook();
    navigation!.select('calendar');
    update();
    footer.hidden = true;
    update();
    expect(messages).toEqual(['inbox', 'calendar']);

    navigation!.select('people');
    expect(window.location.hash).toBe('#path=/people');
    update();
    footer.hidden = false;
    footer.querySelector('button')?.removeAttribute('aria-selected');
    footer.lastElementChild?.setAttribute('aria-selected', 'true');
    update();
    vi.advanceTimersByTime(8000);
    update();
    expect(messages).toEqual(['inbox', 'calendar', 'people']);
  });

  it('keeps the navigation through a history change and clears it when the footer never returns', () => {
    vi.useFakeTimers();
    const { window, footer, update, messages } = outlook();
    window.history.replaceState(null, '', '#path=/calendar');
    footer.hidden = true;
    update();
    expect(messages).toEqual(['inbox', 'calendar']);
    vi.advanceTimersByTime(8000);
    update();
    expect(messages[messages.length - 1]).toBe('');
  });

  it('clears the held section when the message editor replaces the footer', () => {
    vi.useFakeTimers();
    const { navigation, footer, window, update, messages } = outlook();
    navigation!.select('calendar');
    footer.hidden = true;
    window.document.querySelector('main')!.innerHTML = '<input aria-label="Betreff">';
    navigation!.select('people');
    expect(window.location.hash).toBe('#path=/calendar');
    update();
    expect(messages).toEqual(['inbox', 'calendar', '']);
  });

  it('does not establish the navigation from an unauthenticated page or a hash alone', () => {
    const login = outlook('/owa/auth/logon.aspx#path=/mail');
    expect(login.navigation).toBeUndefined();
    expect(login.window.getComputedStyle(login.window.document.body).backgroundColor).toBe('rgb(255, 255, 255)');
    const { window, footer, update, messages } = outlook();
    footer.hidden = true;
    update();
    window.history.replaceState(null, '', '#path=/people');
    update();
    expect(messages).toEqual(['inbox', '']);
  });

  it('skips a list scan during ordinary inbox scrolling and still protects bottom controls', async () => {
    const { window, messages, flush, hasFrame } = outlook('/owa/#path=/mail', true);
    const lane = window.document.querySelector('.scrollContainer')!;
    expect(messages[messages.length - 1]).toBe('inbox:edge');
    await Promise.resolve();
    flush();
    lane.dispatchEvent(new window.Event('scroll'));
    expect(hasFrame()).toBe(false);

    const anchored = window.document.createElement('button');
    anchored.style.position = 'sticky';
    anchored.style.bottom = '0';
    lane.append(anchored);
    await Promise.resolve();
    flush();
    expect(messages[messages.length - 1]).toBe('inbox');
  });
});
