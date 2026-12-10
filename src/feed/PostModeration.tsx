import { useState } from 'react';
import { POST_REPORT_REASONS, type ModerationEntry, type ModerationPage } from '../../functions/src/model';
import { FeedGallery } from './FeedCards';
import { FeedMessage, useFeedAction } from './FeedForms';
import { LoadState } from './LoadState';
import { feedCall } from './client';
import { dateTime } from './presentation';
import { useResource } from './useResource';

const openReports = () => feedCall('postReports', { cursor: null });
const openSafety = () => feedCall('safetyReports');
const loadFilter = () => feedCall('publicationFilter');

export function PostModeration() {
  const first = useResource(true, openReports);
  const safety = useResource(true, openSafety);
  const filter = useResource(true, loadFilter);
  const [older, setOlder] = useState<ModerationPage>();
  const more = useFeedAction();
  const entries = [...(first.value?.entries ?? []), ...(older?.entries ?? [])];
  const cursor = older ? older.cursor : first.value?.cursor;
  const reload = () => { setOlder(undefined); first.retry(); };

  return <div className="portal-stack feed-form">
    <section className="portal-panel feed-panel">
      <h2>Kanäle und Konten</h2>
      <LoadState loading={!safety.value} error={safety.error} retry={safety.retry}>
        {!safety.value?.length && <p>Es gibt keine offenen Kanal- oder Kontomeldungen.</p>}
        {safety.value?.map(entry => <article className="feed-panel" key={entry.key}>
          <h3>{entry.name}</h3>
          <p>{entry.kind === 'channel' ? 'Kanal' : 'Veröffentlichendes Konto'} · {entry.count} {entry.count === 1 ? 'Meldung' : 'Meldungen'}{entry.hidden && ' · Gesperrt'}</p>
          <ReportReasons reports={entry.reports} />
          <ModerationActions hidden={entry.hidden} onDecision={async decision => {
            await feedCall('reviewSafetyReport', { id: entry.key, decision });
            safety.retry();
          }} />
        </article>)}
      </LoadState>
    </section>
    <details className="portal-panel feed-panel">
      <summary>Textfilter verwalten</summary>
      <LoadState loading={!filter.value} error={filter.error} retry={filter.retry}>
        {filter.value && <FilterForm phrases={filter.value} />}
      </LoadState>
    </details>
    <h2>Beiträge</h2>
    <LoadState loading={!first.value} error={first.error} retry={reload}>
    <div className="portal-stack">
      {!entries.length && <section className="portal-panel"><p>Es gibt keine offenen Meldungen.</p></section>}
      {entries.map(entry => <ReportEntry key={entry.id} entry={entry} onReviewed={reload} />)}
      <FeedMessage text={more.error} error />
      {cursor && <button className="feed-button" type="button" disabled={more.busy} onClick={() => void more.perform(async () => {
        const page = await feedCall('postReports', { cursor });
        setOlder(previous => ({ entries: [...(previous?.entries ?? []), ...page.entries], cursor: page.cursor }));
      })}>Weitere Meldungen</button>}
    </div>
    </LoadState>
  </div>;
}

function FilterForm({ phrases }: { phrases: string[] }) {
  const [current, setCurrent] = useState(phrases.join('\n'));
  const [saved, setSaved] = useState(false);
  const action = useFeedAction();
  return <form className="feed-form" onSubmit={event => {
    event.preventDefault();
    void action.perform(async () => {
      const next = current.split('\n').map(value => value.trim()).filter(Boolean);
      const stored = await feedCall('publicationFilter', { phrases: next });
      setCurrent(stored.join('\n'));
      setSaved(true);
    });
  }}>
    <label>Gesperrte Wörter oder Phrasen, eine pro Zeile
      <textarea rows={4} maxLength={4049} value={current} onChange={event => { setCurrent(event.target.value); setSaved(false); }} />
    </label>
    <button className="feed-button" type="submit" disabled={action.busy}>Textfilter speichern</button>
    <FeedMessage text={action.error} error />
    <FeedMessage text={saved ? 'Textfilter gespeichert.' : ''} />
  </form>;
}

function ReportReasons({ reports }: { reports: ModerationEntry['reports'] }) {
  return <details className="portal-inline-action">
    <summary>Meldegründe</summary>
    <ul>{reports.map((report, index) => <li key={index}>
      {POST_REPORT_REASONS[report.reason]}{report.detail && ` – ${report.detail}`}
    </li>)}</ul>
  </details>;
}

function ModerationActions({ hidden, onDecision }: { hidden: boolean; onDecision: (decision: 'hide' | 'approve') => Promise<void> }) {
  const action = useFeedAction();
  return <>
    <FeedMessage text={action.error} error />
    <div className="feed-actions portal-inline-action">
      <button className="feed-button feed-primary" type="button" disabled={action.busy} onClick={() => void action.perform(() => onDecision('approve'))}>Freigeben</button>
      {!hidden && <button className="feed-button" type="button" disabled={action.busy} onClick={() => void action.perform(() => onDecision('hide'))}>Sperren</button>}
    </div>
  </>;
}

function ReportEntry({ entry, onReviewed }: { entry: ModerationEntry; onReviewed: () => void }) {
  const action = useFeedAction();
  const post = entry.post;
  const review = (decision: 'hide' | 'approve') => void action.perform(async () => {
    await feedCall('reviewPostReport', { id: entry.id, decision });
    onReviewed();
  });
  return <article className="portal-panel feed-panel">
    <div className="portal-profile-top">
      <h2>{post?.author.name || 'Beitrag nicht verfügbar'}</h2>
      <span className="portal-badge portal-pending">{entry.count} {entry.count === 1 ? 'Meldung' : 'Meldungen'}{entry.hidden && ' · Ausgeblendet'}</span>
    </div>
    {post && <>
      <small>{dateTime.format(post.publishedAt)}{post.course && ` · Kurs ${post.course.name}`}{post.archived && ' · Archiviert'}</small>
      {post.courses && <p>Kurse: {post.courses.map(course => course.name).join(', ')}</p>}
      {post.title && <h3>{post.title}</h3>}
      {post.text && <p className="portal-post-text">{post.text}</p>}
      {post.photos.length > 0 && <div className="portal-moderation-media"><FeedGallery photos={post.photos} /></div>}
      {post.link && <p><a className="portal-link" href={post.link} target="_blank" rel="noopener noreferrer">Beitragslink öffnen</a></p>}
    </>}
    <ReportReasons reports={entry.reports} />
    <FeedMessage text={action.error} error />
    <div className="feed-actions portal-inline-action">
      <button className="feed-button feed-primary" type="button" disabled={action.busy} onClick={() => review('approve')}>
        {post ? 'Freigeben' : 'Meldungen abschließen'}
      </button>
      {!entry.hidden && post && <button className="feed-button" type="button" disabled={action.busy} onClick={() => review('hide')}>Ausblenden</button>}
    </div>
  </article>;
}
