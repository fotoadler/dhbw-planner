import { useLayoutEffect, useRef, type ReactNode } from 'react';

type FeedMode = 'feed' | 'discover';

export function FeedHomePager({ mode, onChange, feedRef, feed, discover, notice }: {
  mode: FeedMode; onChange: (mode: FeedMode) => void;
  feedRef: (node: HTMLDivElement | null) => void;
  feed: ReactNode; discover: ReactNode; notice?: ReactNode;
}) {
  const pager = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const selected = useRef(mode);
  const requested = useRef<FeedMode | null>(null);
  const tabs = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const node = pager.current;
    const pill = indicator.current;
    if (!node || !pill) return;
    let width = -1;
    const resize = () => {
      if (node.clientWidth === width) return;
      width = node.clientWidth;
      const destination = requested.current ?? selected.current;
      const page = destination === 'discover' ? 1 : 0;
      node.scrollTo({ left: page * node.clientWidth, behavior: 'instant' });
      pill.style.setProperty('--feed-page-offset', page.toString());
      if (tabs.current) tabs.current.dataset.visiblePage = destination;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const node = pager.current;
    if (!node) return;
    if (selected.current === mode && !requested.current) return;
    requested.current = mode;
    const left = mode === 'discover' ? node.clientWidth : 0;
    if (Math.abs(node.scrollLeft - left) <= 1) {
      node.scrollTo({ left, behavior: 'instant' });
      selected.current = mode;
      requested.current = null;
      return;
    }
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    node.scrollTo({ left, behavior });
  }, [mode]);

  return <>
    <div className="feed-home-tools">
      <div ref={tabs} className="feed-mode" role="group" aria-label="Feed-Ansicht">
        <span ref={indicator} className="feed-mode-indicator" aria-hidden="true" />
        <button type="button" data-page="feed" aria-pressed={mode === 'feed'} onClick={() => onChange('feed')}>Mein Feed</button>
        <button type="button" data-page="discover" aria-pressed={mode === 'discover'} onClick={() => onChange('discover')}>Entdecken</button>
      </div>
    </div>
    {notice}
    <div className="feed-home-pager" ref={pager} data-tab-scroll onPointerDown={() => { requested.current = null; }} onScroll={event => {
      const visible = event.currentTarget;
      if (!visible.clientWidth) return;
      const fraction = Math.max(0, Math.min(1, visible.scrollLeft / visible.clientWidth));
      indicator.current?.style.setProperty('--feed-page-offset', fraction.toString());
      const next = fraction >= 0.5 ? 'discover' : 'feed';
      if (tabs.current) tabs.current.dataset.visiblePage = next;
      const target = requested.current;
      if (target) {
        if (Math.abs(visible.scrollLeft - (target === 'discover' ? visible.clientWidth : 0)) <= 1) {
          selected.current = target;
          requested.current = null;
        }
        return;
      }
      if (selected.current !== next) {
        selected.current = next;
        onChange(next);
      }
    }}>
      <div className="feed-view feed-home-pane" aria-hidden={mode !== 'feed'}
        ref={node => { if (node) node.inert = mode !== 'feed'; feedRef(node); }}>{feed}</div>
      <div className="feed-view feed-home-pane" aria-hidden={mode !== 'discover'}
        ref={node => { if (node) node.inert = mode !== 'discover'; }}>{discover}</div>
    </div>
  </>;
}
