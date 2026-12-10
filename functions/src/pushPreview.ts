import type { PostDraft, Profile } from './model.js';

export const PUSH_TEASER_LIMIT = 40;
export const PUSH_TITLE_LIMIT = 30;

export function normalizePushText(value: string) {
  return value.replace(/\s+/gu, ' ').trim();
}

export function pushTextLength(value: string) {
  return Array.from(value).length;
}

export function buildPushPreview(
  profile: Pick<Profile, 'name' | 'handle'> | undefined,
  draft: Pick<PostDraft, 'kind' | 'title' | 'text'>,
  teaser = '',
) {
  const name = normalizePushText(profile?.name ?? '');
  const handle = profile?.handle ? '@' + normalizePushText(profile.handle) : '';
  const title = [name, handle].find(value => value && pushTextLength(value) <= PUSH_TITLE_LIMIT) ?? 'Campus-Feed';
  const body = [teaser, draft.title, draft.text].map(normalizePushText)
    .find(value => value && pushTextLength(value) <= PUSH_TEASER_LIMIT) ??
    (draft.kind === 'event' ? 'Neuer Termin im Campus-Feed' : 'Neuer Beitrag im Campus-Feed');
  return { title, body };
}
