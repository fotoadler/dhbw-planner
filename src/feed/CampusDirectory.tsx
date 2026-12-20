import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CAMPUS_NAMES, type Campus, type Profile } from './shared/model';
import { feedCall } from './client';
import { isNewCampusProfile } from './useCampusProfileNotice';
import './campusDirectory.css';

const campuses = (Object.keys(CAMPUS_NAMES) as Campus[])
  .sort((a, b) => CAMPUS_NAMES[a].localeCompare(CAMPUS_NAMES[b], 'de'));

function isEverywhere(selection: Profile['campuses']) {
  return selection === 'all' || campuses.every(site => selection.includes(site));
}

type Directory = { local: Profile[]; global: Profile[] };
type Entry = Directory | 'error';
type Props = {
  campus?: Campus;
  following: readonly string[];
  active: boolean;
  now: number;
  row: (profile: Profile, options: { recent: boolean; showCampus: boolean }) => ReactNode;
};

// Read the same viewer-filtered directory as the home campus. A page may
// be empty after moderation filters even when the next page has results.
async function readCampus(campus: Campus, cancelled: () => boolean): Promise<Directory> {
  const profiles = new Map<string, Profile>();
  const cursors = new Set<string>();
  let after: string | null = null;
  do {
    const page: { list: Profile[]; after: string | null } = await feedCall('profiles', { campus, after });
    for (const profile of page.list) profiles.set(profile.id, profile);
    after = page.after;
    if (after && cursors.has(after)) throw new Error('Repeated directory cursor');
    if (after) cursors.add(after);
  } while (after && !cancelled());
  const result: Directory = { local: [], global: [] };
  for (const profile of profiles.values()) {
    if (isEverywhere(profile.campuses)) result.global.push(profile);
    else if (profile.campuses.includes(campus)) result.local.push(profile);
  }
  return result;
}

export function CampusDirectory({ campus, active, now, row, following }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [entries, setEntries] = useState<Partial<Record<Campus, Entry>>>({});
  const [retry, setRetry] = useState(0);
  const loadedAt = useRef<Partial<Record<Campus, number>>>({});
  const [opened, setOpened] = useState<Campus[]>([]);
  const home = campus && entries[campus];

  useEffect(() => {
    if (!active) {
      if (campus) delete loadedAt.current[campus];
      return;
    }
    let cancelled = false;
    const queue = campuses.filter(site => site !== campus && expanded &&
      Date.now() - (loadedAt.current[site] ?? 0) > 60_000);
    if (campus && !loadedAt.current[campus]) queue.unshift(campus);
    const worker = async () => {
      while (!cancelled && queue.length) {
        const site = queue.shift()!;
        const value = await readCampus(site, () => cancelled).catch(() => 'error' as const);
        if (cancelled) return;
        loadedAt.current[site] = Date.now();
        setEntries(previous => ({ ...previous, [site]: value }));
      }
    };
    for (let i = 0; i < 3; i++) void worker();
    return () => { cancelled = true; };
  }, [active, campus, expanded, retry]);

  const retryButton = (site: Campus) => <button type="button" className="feed-button"
    aria-label={CAMPUS_NAMES[site] + ' erneut laden'} onClick={() => {
      delete loadedAt.current[site];
      setEntries(previous => ({ ...previous, [site]: undefined }));
      setRetry(value => value + 1);
    }}>Erneut laden</button>;
  const rows = (profiles: Profile[]) => [...profiles]
    .sort((a, b) => (isNewCampusProfile(b.newAt, now) ? b.newAt! : 0) - (isNewCampusProfile(a.newAt, now) ? a.newAt! : 0))
    .map(entry => row(entry, { recent: !following.includes(entry.id) && isNewCampusProfile(entry.newAt, now), showCampus: false }));
  const general = campus ? home : Object.values(entries).find(entry => entry && entry !== 'error');
  return <>
    {campus && <>
      <h3>Am Campus {CAMPUS_NAMES[campus]}</h3>
      {!home ? <p className="feed-muted" role="status">Kanäle werden geladen …</p>
        : home === 'error' ? retryButton(campus)
        : home.local.length ? <div className="feed-panel feed-directory">{rows(home.local)}</div>
        : <p className="feed-muted">Noch keine Kanäle an diesem Standort.</p>}
    </>}
    {general && general !== 'error' && general.global.length > 0 && <>
      <h3>Standortübergreifend</h3>
      <div className="feed-panel feed-directory">{rows(general.global)}</div>
    </>}
    <div className="feed-campus-browser">
      <button type="button" className="feed-campus-toggle" aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}>{campus ? 'Weitere Standorte' : 'Alle Standorte'}</button>
      {expanded && <div className="feed-panel feed-directory">
        {campuses.filter(site => site !== campus).map(site => {
          const entry = entries[site];
          const open = opened.includes(site);
          const count = entry && entry !== 'error' ? entry.local.length : undefined;
          return <div className="feed-campus-group" key={site}>
            {entry === 'error' ? <div className="feed-campus-error">{CAMPUS_NAMES[site]}{retryButton(site)}</div>
              : <>
                <button type="button" className="feed-campus-toggle" disabled={!count} aria-expanded={open}
                  onClick={() => setOpened(previous => previous.includes(site)
                    ? previous.filter(value => value !== site) : [...previous, site])}>
                  <span>{CAMPUS_NAMES[site]}</span>
                  <small>{count === undefined ? '…' : count + (count === 1 ? ' Kanal' : ' Kanäle')}</small>
                </button>
                {open && entry && rows(entry.local)}
              </>}
          </div>;
        })}
      </div>}
    </div>
  </>;
}
