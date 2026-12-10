import { useLayoutEffect, useRef, useState } from 'react';
import type { DualisPage } from './backNavigation';
import { DualisView } from './DualisView';
import type { UseDualis } from './useDualis';

const pages: { id: DualisPage; label: string }[] = [
  { id: 'overview', label: 'Übersicht' },
  { id: 'exams', label: 'Prüfungen' },
  { id: 'documents', label: 'Dokumente' },
];

export function DualisPager({ dualis, site, page, onChange }: {
  dualis: UseDualis;
  site?: string;
  page: DualisPage;
  onChange: (page: DualisPage) => void;
}) {
  const pager = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const selected = useRef(page);
  const [visited, setVisited] = useState<DualisPage[]>([page]);

  const scrollTo = (next: DualisPage, smooth: boolean) => {
    const node = pager.current;
    if (!node) return;
    const behavior = smooth && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant';
    node.scrollTo({ left: pages.findIndex(item => item.id === next) * node.clientWidth, behavior });
  };

  useLayoutEffect(() => {
    const node = pager.current;
    if (!node) return;
    const resize = () => {
      const index = pages.findIndex(item => item.id === selected.current);
      node.scrollTo({ left: index * node.clientWidth, behavior: 'instant' });
      indicator.current?.style.setProperty('--dualis-page-offset', String(index));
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
      scrollTo(page, true);
    }
  }, [page]);

  return <div className="dualis-pager-shell">
    <div className="dualis__subnav">
      <nav className="segmented dualis-pager-tabs" aria-label="Dualis-Ansicht">
        <span ref={indicator} className="dualis-pager-indicator" aria-hidden="true" />
        {pages.map(item => <button key={item.id} type="button" aria-pressed={page === item.id}
          onClick={() => scrollTo(item.id, true)}>{item.label}</button>)}
      </nav>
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
      indicator.current?.style.setProperty('--dualis-page-offset', String(offset));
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
