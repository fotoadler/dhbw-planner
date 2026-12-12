import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { SegmentedNavigation } from '../ui/SegmentedNavigation';

type FeedMode = 'feed' | 'discover';

const feedModes = [
  { id: 'feed', label: 'Mein Feed' },
  { id: 'discover', label: 'Entdecken' },
] as const;

export function FeedHomePager({ mode, onChange, feedRef, feed, discover, notice, iosNative }: {
  mode: FeedMode; onChange: (mode: FeedMode) => void;
  feedRef: (node: HTMLDivElement | null) => void;
  feed: ReactNode; discover: ReactNode; notice?: ReactNode; iosNative?: boolean;
}) {
  const pager = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const selected = useRef(mode);
  const requested = useRef<FeedMode | null>(null);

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
      pill.style.setProperty('--segment-offset', page.toString());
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
      <SegmentedNavigation label="Feed-Ansicht" items={feedModes} selected={mode}
        indicatorRef={indicator} iosNative={iosNative ? 'feed' : undefined} onSelect={onChange} />
    </div>
    {notice}
    <div className="feed-home-pager" ref={pager} data-tab-scroll onPointerDown={() => { requested.current = null; }} onScroll={event => {
      const visible = event.currentTarget;
      if (!visible.clientWidth) return;
      const fraction = Math.max(0, Math.min(1, visible.scrollLeft / visible.clientWidth));
      indicator.current?.style.setProperty('--segment-offset', fraction.toString());
      const next = fraction >= 0.5 ? 'discover' : 'feed';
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
