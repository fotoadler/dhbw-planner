import { useLayoutEffect, useRef, useState } from 'react';
import type { DualisPage } from './backNavigation';
import { DualisView } from './DualisView';
import { SegmentedNavigation } from './SegmentedNavigation';
import type { UseDualis } from './useDualis';

const pages: { id: DualisPage; label: string }[] = [
  { id: 'overview', label: 'Übersicht' },
  { id: 'exams', label: 'Prüfungen' },
  { id: 'documents', label: 'Dokumente' },
];

export function DualisPager({ dualis, site, page, onChange, iosNative }: {
  dualis: UseDualis;
  site?: string;
  page: DualisPage;
  onChange: (page: DualisPage) => void;
  iosNative?: boolean;
}) {
  const subnav = useRef<HTMLDivElement>(null);
  const pager = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const selected = useRef(page);
  const [visited, setVisited] = useState<DualisPage[]>([page]);

  useLayoutEffect(() => {
    const bar = subnav.current;
    const navigation = bar?.querySelector('.segmented-navigation');
    const logout = bar?.querySelector('.dualis__logoutbtn');
    if (!bar || !navigation || !logout || iosNative) return;
    const range = document.createRange();
    if (typeof range.getBoundingClientRect !== 'function') return;
    const buttons = Array.from(navigation.querySelectorAll('button'));
    const horizontalPadding = (style: CSSStyleDeclaration) =>
      parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const resize = () => {
      // Android can enlarge WebView text without changing the CSS viewport.
      const segmentWidth = Math.max(...buttons.map(button => {
        range.selectNodeContents(button);
        return range.getBoundingClientRect().width + horizontalPadding(getComputedStyle(button));
      }));
      const gap = parseFloat(getComputedStyle(bar).columnGap) || 0;
      const needed = Math.ceil(segmentWidth) * buttons.length +
        horizontalPadding(getComputedStyle(navigation)) + gap + logout.getBoundingClientRect().width;
      bar.toggleAttribute('data-wrap-segments', needed > bar.clientWidth);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(bar);
    observer.observe(navigation);
    window.addEventListener('resize', resize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
      bar.removeAttribute('data-wrap-segments');
    };
  }, [iosNative]);

  useLayoutEffect(() => {
    const node = pager.current;
    if (!node) return;
    const resize = () => {
      const index = pages.findIndex(item => item.id === selected.current);
      node.scrollTo({ left: index * node.clientWidth, behavior: 'instant' });
      indicator.current?.style.setProperty('--segment-offset', String(index));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    setVisited(previous => previous.includes(page) ? previous : [...previous, page]);
    if (selected.current !== page) {
      selected.current = page;
      const index = pages.findIndex(item => item.id === page);
      const node = pager.current;
      node?.scrollTo({ left: index * node.clientWidth, behavior: 'instant' });
      indicator.current?.style.setProperty('--segment-offset', String(index));
    }
  }, [page]);

  return <div className="dualis-pager-shell">
    <div className="dualis__subnav" ref={subnav}>
      <SegmentedNavigation label="Dualis-Ansicht" items={pages} selected={page}
        iosNative={iosNative ? 'dualis' : undefined}
        indicatorRef={indicator} onSelect={onChange} />
      <button type="button" className="iconbtn dualis__logoutbtn" aria-label="Abmelden" onClick={() => {
        onChange('overview');
        void dualis.logout();
      }}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <path d="m16 17 5-5-5-5" />
          <path d="M21 12H9" />
        </svg>
      </button>
    </div>
    <div className="dualis-pager" ref={pager} data-tab-scroll onScroll={event => {
      const node = event.currentTarget;
      if (!node.clientWidth) return;
      const offset = Math.max(0, Math.min(2, node.scrollLeft / node.clientWidth));
      indicator.current?.style.setProperty('--segment-offset', String(offset));
      const next = pages[Math.round(offset)].id;
      if (selected.current !== next) {
        selected.current = next;
        onChange(next);
      }
    }}>
      {pages.map(item => <div className="dualis-pager-page" key={item.id} aria-hidden={page !== item.id}
        ref={node => { if (node) node.inert = page !== item.id; }}>
        {visited.includes(item.id) && <DualisView dualis={dualis} site={site} page={item.id} />}
      </div>)}
    </div>
  </div>;
}
