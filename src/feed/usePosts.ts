import { useCallback, useEffect, useRef, useState } from 'react';
import type { Campus, FeedPage, Post } from '../../functions/src/model';
import { feedCall, feedError } from './client';

type Page = { items: Post[]; cursor: FeedPage['cursor']; head: FeedPage['cursor']; checkedAt: number; revision: number; removed: string[] };
type Load = 'first' | 'newer' | 'older';
const STORE = 'campus-feed-posts-v1';
const RECENT = 60_000;
const CACHED_POSTS = 30;
const CHECKED_POSTS = 150;
const EMPTY: Page = { items: [], cursor: null, head: null, checkedAt: 0, revision: -1, removed: [] };

function readCache(): Array<[string, Page]> {
  try { const stored = JSON.parse(localStorage.getItem(STORE) ?? '[]'); return Array.isArray(stored) ? stored : []; }
  catch { return []; }
}

export function clearFeedAccountCache(uid: string) {
  try {
    localStorage.removeItem('campus-feed-registrations:' + uid);
    const retained = readCache().filter(([key]) => {
      try { return JSON.parse(key)?.[0] !== uid; } catch { return true; }
    });
    localStorage.setItem(STORE, JSON.stringify(retained));
  } catch { /* Storage is optional. */ }
}

function cursorOf(post: Post | undefined): FeedPage['cursor'] {
  return post ? { publishedAt: post.publishedAt, id: post.id } : null;
}

function saveCache(key: string, page: Page) {
  try {
    const items = page.items.slice(0, CACHED_POSTS);
    const cursor = page.items.length > items.length ? cursorOf(items[items.length - 1]) : page.cursor;
    const previous = readCache().filter(([id]) => id !== key);
    localStorage.setItem(STORE, JSON.stringify([[key, { ...page, items, cursor }], ...previous].slice(0, 6)));
  } catch { /* Unavailable storage leaves the current feed usable. */ }
}

function storedPage(key: string) {
  const stored = readCache().find(([id]) => id === key)?.[1];
  return stored ? { ...EMPTY, ...stored, head: stored.head ?? cursorOf(stored.items[0]) } : EMPTY;
}

export function usePosts(enabled: boolean, key: string, revision: number, profileId?: string, courseKey?: string, active = enabled, campus?: Campus, courseOnly?: boolean) {
  const [display, setDisplay] = useState(() => ({ key, page: enabled ? storedPage(key) : EMPTY }));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const current = useRef(display.page);
  const request = useRef({ pending: false, lastMode: 'first' as Load });
  const seenRevision = useRef(revision);
  const visible = useRef(active);
  visible.current = active;

  const read = useCallback(async (mode: Load) => {
    const state = request.current;
    if (!enabled || !active || state.pending) return;
    const previous = current.current;
    if (mode === 'older' && !previous.cursor) return;
    if (mode === 'newer' && !previous.head) mode = 'first';
    state.pending = true;
    state.lastMode = mode;
    setPending(true);
    setError('');
    try {
      let cursor = mode === 'older' ? previous.cursor : null;
      let changes: FeedPage['changes'];
      const received: Post[] = [];
      do {
        const result = await feedCall('feed', { profileId, courseKey, campus, courseOnly, cursor,
          since: mode === 'newer' ? previous.head : null,
          known: mode !== 'older' && !cursor
            ? { revision: previous.revision, ids: [...previous.items.slice(0, CHECKED_POSTS).map(post => post.id), ...previous.removed] } : undefined });
        received.push(...result.posts);
        cursor = result.cursor;
        changes ??= result.changes;
      } while (request.current === state && visible.current && mode === 'newer' && cursor);
      if (request.current !== state || (mode === 'newer' && cursor)) return;
      const removed = new Set(changes?.removed);
      const replacements = new Map(changes?.posts.map(post => [post.id, post]));
      const prior = previous.items.filter(post => !removed.has(post.id)).map(post => replacements.get(post.id) ?? post);
      const merged = mode === 'first' ? received : mode === 'older' ? [...prior, ...received] : [...received, ...prior];
      const items = [...new Map([...merged.filter(post => !removed.has(post.id)), ...replacements.values()]
        .map(post => [post.id, replacements.get(post.id) ?? post])).values()]
        .sort((a, b) => b.publishedAt - a.publishedAt || (a.id === b.id ? 0 : a.id < b.id ? 1 : -1));
      const page: Page = {
        items, cursor: mode === 'newer' ? previous.cursor : cursor,
        head: mode === 'older' ? previous.head : cursorOf(received[0]) ?? previous.head,
        checkedAt: mode === 'older' ? previous.checkedAt : Date.now(),
        revision: changes?.revision ?? previous.revision,
        removed: [...new Set([...(changes?.removed ?? []), ...previous.removed])]
          .filter(id => !replacements.has(id)).slice(0, CACHED_POSTS),
      };
      current.current = page;
      setDisplay({ key, page });
      saveCache(key, page);
    } catch (cause) {
      if (request.current === state) setError(feedError(cause));
    } finally {
      if (request.current === state) { state.pending = false; setPending(false); }
    }
  }, [active, enabled, key, profileId, courseKey, campus, courseOnly]);

  useEffect(() => {
    request.current = { pending: false, lastMode: 'first' };
    setPending(false);
    setError('');
    const page = enabled ? storedPage(key) : EMPTY;
    current.current = page;
    setDisplay({ key, page });
    return () => { request.current = { pending: false, lastMode: 'first' }; };
  }, [enabled, key]);

  useEffect(() => {
    if (!enabled || !active) return;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - current.current.checkedAt >= RECENT) void read('newer');
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [active, enabled, read]);

  useEffect(() => {
    if (!active || !enabled || pending || seenRevision.current === revision) return;
    seenRevision.current = revision;
    void read('newer');
  }, [active, enabled, pending, read, revision]);

  const load = useCallback(() => { void read('older'); }, [read]);
  const retry = useCallback(() => { void read(request.current.lastMode); }, [read]);
  const page = enabled && display.key === key ? display.page : EMPTY;
  return { items: page.items, more: !!page.cursor, pending, error, load, retry };
}
