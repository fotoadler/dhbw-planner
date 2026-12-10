import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

export type SwipeStep = -1 | 1;

interface Pane { key: string; position: number; content: ReactNode }
interface Props {
  panes: Pane[];
  activeKey: string;
  onChange: (step: SwipeStep) => void;
  canStart?: (step: SwipeStep, target: Element, x: number, viewport: DOMRect) => boolean;
  onMovement?: (offset: number, width: number) => void;
  kind?: 'tabs' | 'calendar';
  disabled?: boolean;
}

export function isCommittedSwipe(distance: number, duration: number, width: number) {
  const threshold = Math.max(43, Math.min(75, width * 0.18));
  const speed = Math.abs(distance) / Math.max(1, duration);
  return Math.abs(distance) >= threshold || (Math.abs(distance) >= 24 && speed >= 0.5);
}

export function SwipeTrack(props: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const current = useRef(props);
  current.current = props;
  const reset = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const root = viewport.current;
    const row = track.current;
    if (!root || !row) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let offset = 0;
    let frame = 0;
    let finishCommitted: (() => void) | undefined;
    let suppressClickUntil = 0;
    let touch: { x: number; y: number; time: number; target: Element; horizontal: boolean; width: number; activeKey: string } | null = null;

    const moveTo = (next: number, width: number) => {
      offset = next;
      row.style.setProperty('--swipe-offset', motion.matches ? '0px' : `${next}px`);
      current.current.onMovement?.(motion.matches ? 0 : next, width);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      finishCommitted = undefined;
    };
    const clear = () => {
      stop();
      touch = null;
      if (offset !== 0) moveTo(0, root.clientWidth);
    };
    reset.current = clear;

    function settle(step?: SwipeStep) {
      stop();
      const width = root!.clientWidth;
      const from = offset;
      const destination = step ? -step * width : 0;
      const duration = step ? 200 : 155;
      const finish = () => {
        stop();
        if (step) flushSync(() => current.current.onChange(step));
        moveTo(0, width);
      };
      if (motion.matches || !width || from === destination) { finish(); return; }
      if (step) finishCommitted = finish;
      const start = performance.now();
      const tick = (now: number) => {
        const progress = Math.max(0, Math.min(1, (now - start) / duration));
        if (progress === 1) { finish(); return; }
        moveTo(from + (destination - from) * (1 - Math.pow(1 - progress, 3)), width);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }

    const cancel = () => {
      if (touch?.horizontal) { suppressClickUntil = performance.now() + 320; settle(); }
      touch = null;
    };

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) { cancel(); return; }
      const { clientX: x, clientY: y } = event.touches[0];
      let target = event.target;
      if (frame) {
        // A second gesture may begin before the previous pane has finished
        // settling. Preserve the accepted navigation and pick up on that pane.
        const committed = finishCommitted;
        if (committed) {
          committed();
          target = document.elementFromPoint?.(x, y) ?? target;
        } else clear();
      }
      if (current.current.disabled || !(target instanceof Element)
        || target.closest('input, textarea, select, [contenteditable], .feed-gallery')) return;
      touch = { x, y, time: performance.now(), target, horizontal: false, width: root.clientWidth, activeKey: current.current.activeKey };
      suppressClickUntil = 0;
    };

    const onMove = (event: TouchEvent) => {
      if (!touch || event.touches.length !== 1) return;
      const dx = event.touches[0].clientX - touch.x;
      const dy = event.touches[0].clientY - touch.y;
      if (!touch.horizontal) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return;
        const step: SwipeStep = dx < 0 ? 1 : -1;
        if (Math.abs(dx) < Math.abs(dy) * 1.2
          || !current.current.panes.some(pane => pane.position === step)
          || current.current.canStart?.(step, touch.target, touch.x, root.getBoundingClientRect()) === false) {
          touch = null;
          return;
        }
        touch.horizontal = true;
        touch.target.dispatchEvent(new Event('planner-horizontal-swipe', { bubbles: true }));
      }
      if (event.cancelable) event.preventDefault();
      if (current.current.kind === 'tabs') event.stopPropagation();
      const step = dx < 0 ? 1 : -1;
      const permitted = current.current.panes.some(pane => pane.position === step)
        && current.current.canStart?.(step, touch.target, touch.x, root.getBoundingClientRect()) !== false;
      moveTo(permitted ? Math.max(-touch.width, Math.min(touch.width, dx)) : 0, touch.width);
    };

    const onEnd = (event: TouchEvent) => {
      const start = touch;
      touch = null;
      if (!start?.horizontal) return;
      if (current.current.kind === 'tabs') event.stopPropagation();
      suppressClickUntil = performance.now() + 320;
      const dx = (event.changedTouches[0]?.clientX ?? start.x) - start.x;
      const step = offset < 0 ? 1 : -1;
      if (start.activeKey === current.current.activeKey && dx * offset > 0 &&
        isCommittedSwipe(dx, performance.now() - start.time, start.width)) settle(step);
      else settle();
    };

    const onClick = (event: MouseEvent) => {
      if (event.detail !== 0 && performance.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    root.addEventListener('touchstart', onStart, { passive: true });
    root.addEventListener('touchmove', onMove, { passive: false });
    root.addEventListener('touchend', onEnd);
    root.addEventListener('touchcancel', cancel);
    root.addEventListener('click', onClick, true);
    return () => {
      clear();
      root.removeEventListener('touchstart', onStart);
      root.removeEventListener('touchmove', onMove);
      root.removeEventListener('touchend', onEnd);
      root.removeEventListener('touchcancel', cancel);
      root.removeEventListener('click', onClick, true);
    };
  }, []);

  useLayoutEffect(() => { reset.current(); }, [props.activeKey, props.disabled]);

  return <div className={`swipe-viewport swipe-viewport--${props.kind ?? 'calendar'}`} ref={viewport}>
    <div className="swipe-track" ref={track}>
      {props.panes.map(({ key, position, content }) => {
        const active = key === props.activeKey;
        return <div className="swipe-pane" data-pane={key} key={key}
          style={{ '--swipe-position': position } as CSSProperties} aria-hidden={!active}
          ref={node => { if (node) node.inert = !active; }}>
          {content}
        </div>;
      })}
    </div>
  </div>;
}
