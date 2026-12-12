import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DualisPager } from '../src/ui/DualisPager';
import type { DualisPage } from '../src/ui/backNavigation';
import type { UseDualis } from '../src/ui/useDualis';

vi.mock('../src/ui/DualisView', () => ({ DualisView: ({ page }: { page: string }) => page }));

let root: Root;
let container: HTMLDivElement;
let pager: HTMLDivElement;
const change = vi.fn();
const scrollTo = vi.fn();

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  change.mockClear();
  scrollTo.mockClear();
  const Observer = class { observe() {} disconnect() {} };
  vi.stubGlobal('ResizeObserver', Observer);
  const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scrollTo });
  restoreScrollTo = () => {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, 'scrollTo', descriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  };

  function Harness() {
    const [page, setPage] = useState<DualisPage>('overview');
    return createElement(DualisPager, {
      page, dualis: {} as UseDualis,
      onChange: value => { change(value); setPage(value); },
    });
  }

  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(createElement(Harness)));
  pager = container.querySelector<HTMLDivElement>('.dualis-pager')!;
  Object.defineProperty(pager, 'clientWidth', { value: 300 });
  scrollTo.mockClear();
});

let restoreScrollTo: () => void;
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  restoreScrollTo();
  vi.unstubAllGlobals();
});

const active = () => container.querySelector('[aria-pressed="true"]')?.textContent;

it('selects Documents directly and shows no intermediate Exams state on tap', () => {
  const documents = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Dokumente')!;
  act(() => documents.click());
  expect(active()).toBe('Dokumente');
  expect(change).toHaveBeenCalledExactlyOnceWith('documents');
  expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ left: 600, behavior: 'instant' });
});

it('still selects the page reached by a horizontal swipe', () => {
  pager.scrollLeft = 300;
  act(() => pager.dispatchEvent(new Event('scroll')));
  expect(active()).toBe('Prüfungen');
  expect(change).toHaveBeenCalledExactlyOnceWith('exams');
  expect(scrollTo).not.toHaveBeenCalled();
});
