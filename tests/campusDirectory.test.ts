import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { CAMPUS_NAMES, type Campus, type Profile } from '../src/feed/shared/model';
import { CampusDirectory } from '../src/feed/CampusDirectory';
import { feedCall } from '../src/feed/client';

vi.mock('../src/feed/client', () => ({ feedCall: vi.fn() }));

it('groups regional channels, counts all visible pages and allows following outside the home campus', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const followed = vi.fn();
  const profile = (id: string, campuses: Profile['campuses']): Profile =>
    ({ id, name: id, campuses, website: '', bio: '' });
  const global = [profile('AStA', 'all'), profile('Alle', Object.keys(CAMPUS_NAMES) as Campus[])];
  const shared = { ...profile('MKE', ['RV', 'FN']), newAt: Date.now() };
  const sport = profile('Sport', ['FN']);
  let offline = true;
  vi.mocked(feedCall).mockImplementation(async (_, data) => {
    if (data?.campus === 'KA' && offline) throw new Error('offline');
    if (data?.campus === 'RV') return { list: [...global, shared, profile('StuV', ['RV'])], after: null };
    if (data?.campus === 'FN') return data.after
      ? { list: [shared, sport], after: null } : { list: [...global, shared], after: 'second' };
    return { list: global, after: null };
  });
  const render = (campus: Campus, following: string[] = []) => act(async () => root.render(createElement(CampusDirectory, {
    key: campus, following, active: true, campus, now: Date.now(),
    row: (p, { recent }) => createElement('button', { key: p.id, 'data-new': recent, onClick: () => followed(p.id) }, p.name),
  })));
  const click = (text: string) => act(async () => Array.from(host.querySelectorAll('button'))
    .find(b => b.textContent?.includes(text))!.click());
  try {
    await render('RV');
    expect(feedCall).toHaveBeenCalledOnce();
    expect(host.querySelector('h3')?.textContent).toBe('Am Campus Ravensburg');
    expect([...host.querySelectorAll('.feed-directory')].map(el => el.textContent)).toEqual(['MKEStuV', 'AStAAlle']);
    expect(host.querySelector('[data-new="true"]')?.textContent).toBe('MKE');
    await render('RV', ['MKE']);
    expect(host.querySelector('[data-new="true"]')).toBeNull();
    await click('Weitere Standorte');
    expect(host.querySelectorAll('.feed-campus-group')).toHaveLength(Object.keys(CAMPUS_NAMES).length - 1);
    expect(host.textContent).toContain('Friedrichshafen2 Kanäle');
    expect(host.textContent).not.toContain('Sport');
    offline = false;
    await click('Erneut laden');
    expect(host.textContent).toContain('Karlsruhe0 Kanäle');
    await click('Friedrichshafen');
    await click('Sport');
    expect(followed).toHaveBeenCalledWith('Sport');
    await click('Weitere Standorte');
    expect(host.textContent).not.toContain('Sport');
    await render('FN');
    expect(host.querySelector('h3')?.textContent).toBe('Am Campus Friedrichshafen');
    expect(host.querySelector('.feed-directory')?.textContent).toBe('MKESport');
    expect(host.textContent).not.toContain('StuV');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
