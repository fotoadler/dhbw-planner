import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { Photo, Post, Profile } from './shared/model';
import { feedMediaUrl } from './config';
import { campusLabel, dateTime, shortDate } from './presentation';
import { PostTextPreview } from './PostTextPreview';
import { ChannelPhase } from './ChannelPhase';
import './postMedia.css';

export function FeedIcon({ kind }: { kind: 'plus' | 'grid' | 'post' | 'heart' | 'photo' | 'calendar' | 'link' | 'more' | 'check' | 'back' | 'person' | 'pin' | 'close' | 'settings' | 'bell' | 'bellOff' }) {
  const paths: Record<typeof kind, ReactNode> = {
    plus: <path d="M12 5v14M5 12h14" />,
    grid: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 12h16M12 4v16" /></>,
    post: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8m-8 4h8m-8 4h5" /></>,
    heart: <path d="M20.8 9.2c0 4.1-8.8 9.4-8.8 9.4s-8.8-5.3-8.8-9.4c0-4.7 5.7-5.9 8.8-2.4 3.1-3.5 8.8-2.3 8.8 2.4z" />,
    photo: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m4 17 5-6 4 4 3-2 5 4M16 8h.01" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></>,
    link: <><path d="M13 5h6v6m0-6-8 8" /><path d="M16 13v5H6V8h5" /></>,
    settings: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="var(--bg)" /><circle cx="15" cy="17" r="2" fill="var(--bg)" /></>,
    more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
    check: <path d="m5 12 4 4L19 6" />,
    back: <path d="m14 6-6 6 6 6" />,
    person: <><circle cx="12" cy="8" r="3" /><path d="M5 20v-2a7 7 0 0 1 14 0v2" /></>,
    pin: <><path d="M18 10c0 4-6 9-6 9s-6-5-6-9a6 6 0 0 1 12 0Z" /><circle cx="12" cy="10" r="2" /></>,
    bell: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />,
    bellOff: <><path d="M18 13c-.4-1.1-.8-2.5-.8-5a5.3 5.3 0 0 0-8.4-4.4M6 9c-.3 6-3 6.4-3 8h14M10 21h4" /><path d="m3 3 18 18" /></>,
    close: <path d="m6 6 12 12M18 6 6 18" />,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[kind]}</svg>;
}

const avatarPalette = ['slate', 'sage', 'sand', 'lilac'] as const;

export function ProfileAvatar({ name, photo }: { name: string; photo?: Photo | null }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toLocaleUpperCase('de-DE');
  const tone = Array.from(name.trim().toLowerCase()).reduce((sum, letter) => sum + (letter.codePointAt(0) ?? 0), 0) % avatarPalette.length;
  return <span className="feed-avatar" data-tone={photo ? undefined : avatarPalette[tone]} aria-hidden="true">{photo
    ? <img src={feedMediaUrl(photo.url)} alt="" />
    : initials}</span>;
}

export function ProfileName({ profile }: { profile: Profile }) {
  return <><strong>{profile.name}</strong><ChannelPhase phase={profile.phase} /></>;
}

export function FeedGallery({ photos, onRemove, onReorder }: {
  photos: Array<Pick<Photo, 'path' | 'url' | 'alt'>>;
  onRemove?: (index: number) => void;
  onReorder?: (index: number, next: number) => void;
}) {
  const slides = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const down = useRef<number | null>(null);
  if (!photos.length) return null;
  const current = Math.min(index, photos.length - 1);
  const move = (next: number) => {
    const scroller = slides.current;
    if (!scroller || !scroller.clientWidth) return;
    const target = Math.max(0, Math.min(photos.length - 1, next));
    scroller.scrollTo({ left: target * scroller.clientWidth, behavior: 'instant' });
    setIndex(target);
  };
  return <div className="feed-gallery">
    <div className="feed-slides" ref={slides} aria-label="Beitragsfotos" role="group"
      onScroll={event => {
        const view = event.currentTarget;
        if (view.clientWidth) setIndex(Math.max(0, Math.min(photos.length - 1, Math.round(view.scrollLeft / view.clientWidth))));
      }}
      onPointerDown={event => {
        if (event.pointerType !== 'mouse' || photos.length < 2) return;
        down.current = event.clientX;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerCancel={() => { down.current = null; }}
      onPointerUp={event => {
        if (down.current === null) return;
        const distance = event.clientX - down.current;
        down.current = null;
        if (Math.abs(distance) > 35) move(current - Math.sign(distance));
      }}>
      {photos.map((photo, position) => <div className="feed-slide" key={photo.path}>
        <img src={feedMediaUrl(photo.url)} alt={photo.alt || 'Beitragsfoto ' + (position + 1)} loading={position === 0 ? 'eager' : 'lazy'} draggable={false} />
      </div>)}
    </div>
    {photos.length > 1 && <>
      <span className="feed-gallery-count" aria-hidden="true">{current + 1}/{photos.length}</span>
      <div className="feed-dots">{photos.map((photo, position) => <button type="button" key={photo.path}
        aria-label={`Foto ${position + 1} von ${photos.length}`} aria-current={position === current ? 'true' : undefined}
        onClick={() => move(position)}><span /></button>)}</div>
    </>}
    {onRemove && <div className="feed-gallery-edit" aria-label={'Foto ' + (current + 1)}>
      <button type="button" className="feed-button" disabled={current === 0} aria-label="Foto nach links verschieben" onClick={() => {
        onReorder?.(current, current - 1);
        move(current - 1);
      }}>←</button>
      <button type="button" className="feed-button" aria-label={`Foto ${current + 1} entfernen`} onClick={() => {
        if (current === photos.length - 1 && current > 0) move(current - 1);
        onRemove(current);
      }}><FeedIcon kind="close" />Entfernen</button>
      <button type="button" className="feed-button" disabled={current === photos.length - 1} aria-label="Foto nach rechts verschieben" onClick={() => {
        onReorder?.(current, current + 1);
        move(current + 1);
      }}>→</button>
    </div>}

  </div>;
}

export function ProfileSubscription({ profile, followed, busy, bellActive, bellBusy, onFollow, onBell }: {
  profile: Profile; followed: boolean; busy: boolean; bellActive: boolean; bellBusy: boolean;
  onFollow: () => void; onBell: () => void;
}) {
  return <div className="feed-profile-subscription">
    <button type="button" className="feed-button feed-follow" aria-pressed={followed}
      aria-label={(followed ? 'Entfolgen: ' : 'Folgen: ') + profile.name} disabled={busy} onClick={onFollow}>
      {followed ? 'Gefolgt' : 'Folgen'}
    </button>
    {followed && <button type="button" className="feed-icon feed-bell"
      aria-label={'Mitteilungen von ' + profile.name} aria-pressed={bellActive}
      disabled={busy || bellBusy} onClick={onBell}>
      <FeedIcon kind={bellActive ? 'bell' : 'bellOff'} />
    </button>}
  </div>;
}

export function ProfileRow({ profile, recent, showCampus = true, onOpen, subscription }: {
  profile: Profile; recent?: boolean; showCampus?: boolean; onOpen: () => void; subscription: ReactNode;
}) {
  const subtitle = profile.handle ? '@' + profile.handle : showCampus ? campusLabel(profile.campuses) : '';
  return <div className="feed-profile-row feed-profile-channel">
    <button type="button" className="feed-author" onClick={onOpen}
      aria-label={[profile.name, profile.phase && 'Phase ' + profile.phase, recent && 'Neu', subtitle].filter(Boolean).join(', ')}>
      <ProfileAvatar name={profile.name} photo={profile.avatar} />
      <strong className="feed-profile-label">{profile.name}</strong>
    </button>
    {(profile.phase || recent) && <span className="feed-profile-badges" aria-hidden="true">
      <ChannelPhase phase={profile.phase} />
      {recent && <span className="feed-new-badge">Neu</span>}
    </span>}
    {subscription}
  </div>;
}

export function postLabel(post: Post) {
  return post.title || post.text.slice(0, 80) || 'Fotobeitrag';
}

export function PostTile({ post, onOpen }: { post: Post; onOpen: () => void }) {
  const cover = post.photos[0];
  const date = post.event?.startsAt ?? post.publishedAt;
  return <button className={cover ? 'feed-tile' : 'feed-tile feed-tile-excerpt'} type="button" data-kind={post.kind}
    onClick={onOpen} aria-label={postLabel(post)}>
    {cover ? <>
      <img src={feedMediaUrl(cover.url)} alt="" loading="lazy" />
      {post.photos.length > 1 && <span className="feed-tile-mark"><FeedIcon kind="photo" /></span>}
    </> : <>
      <FeedIcon kind={post.event ? 'calendar' : 'post'} />
      <strong>{post.title || post.text}</strong>
      <small>{shortDate.format(date)}</small>
    </>}
  </button>;
}

const postControl = 'a, button, input, select, textarea, summary, [contenteditable], [role="button"], [role="link"]';
type PostTap = { x: number; y: number; time: number; type: string };
const tapDistance = 12;
const coordinates = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY });
const distanceFrom = (tap: PostTap, event: PointerEvent) => Math.hypot(tap.x - event.clientX, tap.y - event.clientY);
const isPostControl = (target: EventTarget) => target instanceof Element && target.closest(postControl);

export function PostCard({ post, own, registered, collapseText, onProfile, onLike, likeBusy, onRegister, onCalendar, onAttendees, onEdit, onArchive, onReport, onReportAuthor, onBlockAuthor }: {
  post: Post; own: boolean; registered: boolean; onProfile?: () => void; onLike: (active: boolean) => void; likeBusy: boolean;
  collapseText: boolean;
  onRegister: () => void; onCalendar: () => void; onAttendees: () => void; onEdit?: () => void; onArchive?: () => void;
  onReport?: () => void; onReportAuthor?: () => void; onBlockAuthor?: () => void;
}) {
  const [options, setOptions] = useState(false);
  const [heart, setHeart] = useState<{ x: number; y: number; moment: number }>();
  const down = useRef<(PostTap & { id: number }) | null>(null);
  const previousTap = useRef<PostTap | null>(null);
  const watchTouch = useRef<AbortController>();
  const stopWatching = () => watchTouch.current?.abort();
  const cancelTap = () => {
    stopWatching();
    down.current = null;
    previousTap.current = null;
  };
  useEffect(() => stopWatching, []);

  const past = !!post.event && post.event.startsAt <= Date.now();
  return <article className="feed-post"
    onMouseDown={event => {
      if (event.button === 0 && event.detail === 2 && !isPostControl(event.target)) event.preventDefault();
    }}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0 || isPostControl(event.target)) {
        cancelTap();
        return;
      }
      down.current = { ...coordinates(event), time: event.timeStamp, type: event.pointerType, id: event.pointerId };
      if (event.pointerType === 'touch') {
        stopWatching();
        const controller = new AbortController();
        watchTouch.current = controller;
        document.addEventListener('pointerdown', extra => {
          if (extra.pointerType === 'touch') cancelTap();
        }, { capture: true, signal: controller.signal });
      }
    }}
    onPointerMove={event => {
      const start = down.current;
      if (start?.id === event.pointerId && distanceFrom(start, event) > tapDistance) cancelTap();
    }}
    onPointerUp={event => {
      const start = down.current;
      if (!start || start.id !== event.pointerId) return;
      if (event.timeStamp - start.time > 300 || distanceFrom(start, event) > tapDistance || isPostControl(event.target)) {
        cancelTap();
        return;
      }
      stopWatching();
      down.current = null;
      const prior = previousTap.current;
      if (prior?.type !== start.type || event.timeStamp - prior.time > (start.type === 'mouse' ? 500 : 350) || distanceFrom(prior, event) > 24) {
        previousTap.current = { ...coordinates(event), time: event.timeStamp, type: start.type };
        return;
      }
      previousTap.current = null;
      if (likeBusy) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      setHeart({ x: event.clientX - bounds.left - event.currentTarget.clientLeft,
        y: event.clientY - bounds.top - event.currentTarget.clientTop, moment: event.timeStamp });
      if (!post.liked) onLike(true);
    }}
    onPointerLeave={event => { if (event.pointerType === 'mouse') cancelTap(); }}
    onPointerCancel={cancelTap} onScrollCapture={cancelTap}>
    <div className="feed-post-meta">
      {onProfile ? <button type="button" className="feed-author" onClick={onProfile}>
        <ProfileAvatar name={post.author.name} photo={post.author.avatar} />
        <span><span className="feed-name"><ProfileName profile={post.author} /></span><small>{post.author.handle ? '@' + post.author.handle : campusLabel(post.author.campuses)}</small></span>
      </button> : <div className="feed-author">
        <FeedIcon kind="calendar" /><span><strong>{post.author.name}</strong><small>{post.course && `in Kurs ${post.course.name}`}</small></span>
      </div>}
      <time dateTime={new Date(post.publishedAt).toISOString()}>{shortDate.format(post.publishedAt)}</time>
      {(onEdit || onArchive || onReport || onReportAuthor || onBlockAuthor) && <button type="button" className="feed-icon" aria-label="Beitragsoptionen" aria-expanded={options} onClick={() => setOptions(!options)}><FeedIcon kind="more" /></button>}
    </div>
    {options && <div className="feed-actions feed-post-actions">
      {onEdit && <button className="feed-button" type="button" onClick={onEdit}>Bearbeiten</button>}
      {onArchive && <button className="feed-button" type="button" onClick={onArchive}>Archivieren</button>}
      {onReport && <button className="feed-button" type="button" onClick={() => { setOptions(false); onReport(); }}>Beitrag melden</button>}
      {onReportAuthor && <button className="feed-button" type="button" onClick={() => { setOptions(false); onReportAuthor(); }}>Konto melden</button>}
      {onBlockAuthor && <button className="feed-button" type="button" onClick={() => { setOptions(false); onBlockAuthor(); }}>Konto blockieren</button>}
    </div>}
    {post.event && <div className="feed-event-date"><FeedIcon kind="calendar" /><span>{dateTime.format(post.event.startsAt)} Uhr</span></div>}
    <FeedGallery photos={post.photos} />
    {(post.title || post.text) && <div className="feed-post-copy">
      {post.title && <h3>{post.title}</h3>}
      {post.text && <PostTextPreview text={post.text} enabled={collapseText} />}
    </div>}
    {post.event && <div className="feed-event-meta">
      {post.event.place && <small>{post.event.place}</small>}
      <small>{post.signupCount === 1 ? '1 Person nimmt teil' : `${post.signupCount ?? 0} Personen nehmen teil`}</small>
    </div>}
    {(post.event || post.link) && <div className="feed-post-actions">
      {post.event && (own ? <button type="button" className="feed-button" onClick={onAttendees}>Anmeldungen ansehen</button>
        : registered ? <button type="button" className="feed-button" onClick={onCalendar}><FeedIcon kind="check" /> Angemeldet · Im Kalender öffnen</button>
          : past ? <p className="feed-muted">Der Termin hat bereits begonnen.</p>
            : <button type="button" className="feed-button feed-primary" aria-label={'Anmelden: ' + post.title} onClick={onRegister}>Anmelden</button>)}
      {post.link && <a className="feed-button" href={post.link} target="_blank" rel="noopener noreferrer"><FeedIcon kind="link" />Mehr erfahren</a>}
    </div>}
    <button type="button" className="feed-like" disabled={likeBusy} aria-pressed={post.liked} onClick={() => onLike(!post.liked)}
      aria-label={(post.liked ? 'Gefällt mir entfernen: ' : 'Gefällt mir: ') + postLabel(post)}><FeedIcon kind="heart" /> {post.likes}</button>
    {heart && <span key={heart.moment} className="feed-like-burst" aria-hidden="true" style={{ left: heart.x, top: heart.y }}
      onAnimationEnd={() => setHeart(undefined)}><FeedIcon kind="heart" /></span>}
  </article>;
}
