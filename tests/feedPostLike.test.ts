import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PostCard } from '../src/feed/FeedCards';
import type { Post } from '../src/feed/shared/model';

const post: Post = {
  id: 'campus-beitrag', kind: 'text', title: '', text: 'Hallo vom Campus', photos: [], event: null,
  link: 'https://www.dhbw.de/', author: { id: 'campus', name: 'Campus', bio: '', website: '', campuses: ['RV'] },
  publishedAt: 1_700_000_000_000, likes: 0, liked: false, archived: false, signupCount: 0,
};
let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

function render(liked = false, likeBusy = false) {
  const onLike = vi.fn();
  act(() => root.render(createElement(PostCard, {
    post: { ...post, liked }, own: false, registered: false, collapseText: false, onLike, likeBusy,
    onRegister: vi.fn(), onCalendar: vi.fn(), onAttendees: vi.fn(),
  })));
  return { onLike, card: host.querySelector('article')!, copy: host.querySelector('.feed-post-copy')! };
}

function pointer(target: EventTarget, type: string, time: number, options: Partial<PointerEvent> = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'timeStamp', { value: time });
  Object.assign(event, { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 48, clientY: 76, ...options });
  act(() => target.dispatchEvent(event));
}

function tap(target: Element, time: number, options?: Partial<PointerEvent>) {
  pointer(target, 'pointerdown', time, options);
  pointer(target, 'pointerup', time + 30, options);
}

it.each(['touch', 'mouse'])('adds a like once on a %s double tap and places the heart at the second contact', pointerType => {
  const { onLike, card, copy } = render();
  vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 40, 300, 260));
  tap(copy, 100, { pointerType });
  expect(onLike).not.toHaveBeenCalled();
  tap(copy, 180, { pointerType, clientX: 54 });
  expect(onLike).toHaveBeenCalledExactlyOnceWith(true);
  const heart = host.querySelector<HTMLElement>('.feed-like-burst')!;
  expect(heart.getAttribute('aria-hidden')).toBe('true');
  expect(heart.style.left).toBe('34px');
  expect(heart.style.top).toBe('36px');
  act(() => heart.dispatchEvent(new Event('animationend', { bubbles: true })));
  expect(host.querySelector('.feed-like-burst')).toBeNull();
});

it('keeps an existing like on double tap and lets the heart button remove it', () => {
  const { onLike, copy } = render(true);
  tap(copy, 100);
  tap(copy, 180);
  expect(onLike).not.toHaveBeenCalled();
  expect(host.querySelector('.feed-like-burst')).not.toBeNull();
  act(() => host.querySelector<HTMLButtonElement>('.feed-like')!.click());
  expect(onLike).toHaveBeenCalledExactlyOnceWith(false);
});

it('ignores taps on post controls and while there is already a pending like', () => {
  const { onLike, copy } = render();
  const link = host.querySelector('a')!;
  tap(copy, 100);
  tap(link, 180);
  tap(link, 250);
  tap(copy, 320);
  expect(onLike).not.toHaveBeenCalled();
  const busy = render(false, true);
  tap(busy.copy, 1000);
  tap(busy.copy, 1080);
  expect(busy.onLike).not.toHaveBeenCalled();
  expect(host.querySelector('.feed-like-burst')).toBeNull();
});

it.each(['swipe', 'scroll', 'pinch', 'far-apart taps'])('keeps a %s separate from the double tap', gesture => {
  const { onLike, copy } = render();
  tap(copy, 100);
  pointer(copy, 'pointerdown', 180, gesture === 'far-apart taps' ? { clientX: 90 } : {});
  if (gesture === 'swipe') pointer(copy, 'pointermove', 190, { clientX: 80 });
  if (gesture === 'scroll') pointer(copy, 'pointercancel', 190);
  if (gesture === 'pinch') pointer(document.body, 'pointerdown', 190, { pointerId: 2, isPrimary: false });
  pointer(copy, 'pointerup', 205, gesture === 'far-apart taps' ? { clientX: 90 } : {});
  expect(onLike).not.toHaveBeenCalled();
  expect(host.querySelector('.feed-like-burst')).toBeNull();
});
