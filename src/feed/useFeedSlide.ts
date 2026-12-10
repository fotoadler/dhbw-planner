import { useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { isCommittedSwipe } from '../ui/gestures/SwipeTrack';

type Direction = -1 | 1;

export function useFeedSlide(enabled: boolean, back?: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(back);
  latest.current = back;
  const navigate = useRef<(direction: Direction, action: () => void) => void>((_, action) => action());

  useLayoutEffect(() => {
    const stage = ref.current;
    if (!enabled || !stage) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let offset = 0;
    let frame = 0;
    let suppressClickUntil = 0;
    let touch: { x: number; y: number; time: number; horizontal: boolean } | undefined;

    function draw(next: number) {
      offset = next;
      stage!.style.setProperty('--feed-slide-offset', motion.matches ? '0px' : next + 'px');
      stage!.toggleAttribute('data-feed-sliding', !motion.matches && next > 0);
    }

    function animate(target: number, duration: number, complete?: () => void) {
      const from = offset;
      const finish = () => {
        frame = 0;
        if (complete) flushSync(complete);
        draw(0);
      };
      if (motion.matches || from === target || !stage!.clientWidth) { finish(); return; }
      const start = performance.now();
      function tick(now: number) {
        const progress = Math.max(0, Math.min(1, (now - start) / duration));
        if (progress === 1) { finish(); return; }
        draw(from + (target - from) * (1 - Math.pow(1 - progress, 3)));
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    }

    navigate.current = (direction, action) => {
      // Consume repeated system back events or taps during a committed transition.
      if (frame) return;
      touch = undefined;
      if (direction === 1) animate(stage.clientWidth, 220, action);
      else {
        flushSync(action);
        draw(stage.clientWidth);
        animate(0, 230);
      }
    };

    function start(event: TouchEvent) {
      if (event.touches.length !== 1) { cancel(); return; }
      if (frame || !latest.current || !(event.target instanceof Element)) return;
      if (event.target.closest('input, textarea, select, [contenteditable], .feed-gallery')) return;
      const { clientX: x, clientY: y } = event.touches[0];
      touch = { x, y, time: performance.now(), horizontal: false };
      suppressClickUntil = 0;
    }

    function move(event: TouchEvent) {
      if (!touch || event.touches.length !== 1) return;
      const dx = event.touches[0].clientX - touch.x;
      const dy = event.touches[0].clientY - touch.y;
      if (!touch.horizontal) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return;
        if (dx < Math.abs(dy) * 1.2 || dx < 9) { touch = undefined; return; }
        touch.horizontal = true;
      }
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
      draw(Math.max(0, Math.min(stage!.clientWidth, dx)));
    }

    function end(event: TouchEvent) {
      const initial = touch;
      touch = undefined;
      if (!initial?.horizontal) return;
      event.stopPropagation();
      suppressClickUntil = performance.now() + 320;
      const distance = (event.changedTouches[0]?.clientX ?? initial.x) - initial.x;
      const complete = distance > 0 && offset > 0
        && isCommittedSwipe(distance, performance.now() - initial.time, stage!.clientWidth) ? latest.current : undefined;
      animate(complete ? stage!.clientWidth : 0, complete ? 200 : 150, complete);
    }

    function cancel() {
      if (touch?.horizontal) { suppressClickUntil = performance.now() + 320; animate(0, 150); }
      touch = undefined;
    }

    function click(event: MouseEvent) {
      if (event.detail !== 0 && performance.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopPropagation();
      }
    }

    stage.addEventListener('touchstart', start, { passive: true });
    stage.addEventListener('touchmove', move, { passive: false });
    stage.addEventListener('touchend', end);
    stage.addEventListener('touchcancel', cancel);
    stage.addEventListener('click', click, true);
    return () => {
      cancelAnimationFrame(frame);
      draw(0);
      navigate.current = (_, action) => action();
      stage.removeEventListener('touchstart', start);
      stage.removeEventListener('touchmove', move);
      stage.removeEventListener('touchend', end);
      stage.removeEventListener('touchcancel', cancel);
      stage.removeEventListener('click', click, true);
    };
  }, [enabled]);

  return { ref, go: (direction: Direction, action: () => void) => navigate.current(direction, action) };
}
