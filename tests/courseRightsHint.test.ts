import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ApplyForm } from '../src/feed/FeedForms';
import type { CampusFeedAccount } from '../src/feed/useCampusFeed';
import { feedAccountItems } from '../src/feed/accountMenu';

it('distinguishes course publishing from reading and requires confirmation only for secretariats', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const account = { identity: { verified: true, anonymous: false } } as CampusFeedAccount;
  try {
    expect(feedAccountItems(account).find(item => item.id === 'courses')?.title).toBe('Schreibrechte für Kurse');
    const render = (mode: 'courses' | 'profile') => act(() => root.render(createElement(ApplyForm,
      { mode, account, onDone: vi.fn(), initial: 'MA' })));
    render('courses');
    const box = host.querySelector<HTMLInputElement>('input[name=secretariat]')!;
    expect(box.required).toBe(true);
    expect(box.checkValidity()).toBe(false);
    expect(box.closest('label')?.textContent).toContain('Sekretariat');
    act(() => box.click());
    expect(box.checkValidity()).toBe(true);
    render('profile');
    expect(host.querySelector('input[name=secretariat]')).toBeNull();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
