import { useLayoutEffect, useRef, useState, type CSSProperties, type Ref } from 'react';
import { layoutIOSSegments, type IOSSegmentSlot } from './useNativePlannerUI';

interface Props<Item extends string> {
  label: string;
  items: readonly { id: Item; label: string }[];
  selected: Item;
  onSelect: (item: Item) => void;
  className?: string;
  indicatorRef?: Ref<HTMLSpanElement>;
  iosNative?: IOSSegmentSlot;
}

export function SegmentedNavigation<Item extends string>({
  label, items, selected, onSelect, className, indicatorRef, iosNative,
}: Props<Item>) {
  const anchor = useRef<HTMLElement>(null);
  const selectedIndex = Math.max(0, items.findIndex(item => item.id === selected));
  const nativeConfig = useRef({ label, items, selectedIndex });
  nativeConfig.current = { label, items, selectedIndex };
  const scheduleLayout = useRef<() => void>();
  const [nativeReady, setNativeReady] = useState(false);

  useLayoutEffect(() => {
    const node = anchor.current;
    if (!iosNative || !node) return;
    let frame = 0;
    let pending = false;
    let dirty = false;
    let disposed = false;
    let moving = false;
    let last = '';

    async function publish() {
      frame = 0;
      if (disposed) return;
      if (pending) { dirty = true; return; }
      const { x, y, width, height } = node!.getBoundingClientRect();
      const config = nativeConfig.current;
      const layout = width && height ? {
        label: config.label, items: config.items.map(item => item.label), selected: config.selectedIndex,
        frame: { x, y, width, height }, viewportWidth: window.innerWidth, moving,
      } : undefined;
      const key = JSON.stringify(layout ?? null);
      if (key === last) return;
      last = key;
      pending = true;
      try {
        await layoutIOSSegments(iosNative!, layout);
        if (!disposed) setNativeReady(Boolean(layout));
      } catch {
        if (!disposed) setNativeReady(false);
      } finally {
        pending = false;
        if (dirty && !disposed) { dirty = false; schedule(); }
      }
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(() => { void publish(); });
    }

    const onSwipe = (event: Event) => {
      moving = Boolean((event as CustomEvent<number>).detail);
      schedule();
    };
    scheduleLayout.current = schedule;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(node);
    if (node.parentElement) observer?.observe(node.parentElement);
    window.addEventListener('resize', schedule);
    window.addEventListener('planner-segments-layout', schedule);
    window.addEventListener('planner-tabs-movement', onSwipe);
    schedule();
    return () => {
      disposed = true;
      scheduleLayout.current = undefined;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('planner-segments-layout', schedule);
      window.removeEventListener('planner-tabs-movement', onSwipe);
      setNativeReady(false);
      void layoutIOSSegments(iosNative).catch(() => {});
    };
  }, [iosNative]);

  useLayoutEffect(() => { scheduleLayout.current?.(); }, [label, items, selectedIndex]);

  const style = {
    '--segment-count': items.length,
    '--segment-index': selectedIndex,
  } as CSSProperties;

  return (
    <nav ref={anchor} className={['segmented-navigation', className].filter(Boolean).join(' ')}
      aria-label={label} aria-hidden={iosNative && nativeReady ? true : undefined} style={style}
      data-ios-segments={iosNative} data-ios-segments-mounted={iosNative && nativeReady ? '' : undefined}
      data-scroll-driven={indicatorRef ? '' : undefined}>
      <span ref={indicatorRef} className="segmented-navigation__indicator" aria-hidden="true" />
      {items.map((item, index) => (
        <button key={item.id} type="button" data-segment-index={iosNative ? index : undefined}
          aria-pressed={item.id === selected} onClick={() => onSelect(item.id)}>
          {item.label}
        </button>
      ))}
    </nav>
  );
}
