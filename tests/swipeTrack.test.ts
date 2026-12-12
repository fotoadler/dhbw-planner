import { act, createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adjacentPlanDay, calendarPreviewWeeks } from '../src/ui/calendarPaging';
import { isCommittedSwipe, SwipeTrack } from '../src/ui/gestures/SwipeTrack';
import { monthWeekKeys } from '../src/ui/monthLayout';

function touch(target: HTMLElement, type: string, x: number, y: number) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
  Object.defineProperty(event, 'changedTouches', { value: [{ clientX: x, clientY: y }] });
  return target.dispatchEvent(event);
}

describe('Kalendervorschau', () => {
  it('behält geplante Wochenenden und überspringt leere Wochenenden außerhalb der aktuellen Woche', () => {
    expect(adjacentPlanDay('2026-12-18', 1, '2026-12-08', new Set())).toBe('2026-12-21');
    expect(adjacentPlanDay('2026-12-18', 1, '2026-12-08', new Set(['2026-12-19']))).toBe('2026-12-19');
    expect(adjacentPlanDay('2026-12-11', 1, '2026-12-12', new Set())).toBe('2026-12-12');
    expect(adjacentPlanDay('2026-12-11', 1, '2026-12-13', new Set())).toBe('2026-12-13');
    expect(adjacentPlanDay('2026-12-12', 1, '2026-12-12', new Set())).toBe('2026-12-14');
  });

  it('lädt bei Rapla die sichtbaren Wochen aller drei Monatsraster nur einmal', () => {
    const weeks = calendarPreviewWeeks('2026-12-31', 'month');
    const expected = new Set(['2026-11-30', '2026-12-31', '2027-01-31'].flatMap(monthWeekKeys));
    expect(new Set(weeks)).toEqual(expected);
    expect(weeks.length).toBe(expected.size);
    expect(calendarPreviewWeeks('2026-12-31', 'week')).toEqual(['2026-12-28', '2026-12-21', '2027-01-04']);
  });
});

describe('Wischschiene', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('akzeptiert kurze schnelle Bewegungen und verwirft kurze langsame Bewegungen', () => {
    expect(isCommittedSwipe(-34, 43, 402)).toBe(true);
    expect(isCommittedSwipe(34, 220, 402)).toBe(false);
    expect(isCommittedSwipe(-20, 15, 402)).toBe(false);
    expect(isCommittedSwipe(105, 420, 402)).toBe(true);
  });

  it('zeigt die Nachbaransicht im DOM, hält Eingaben und gleitet bei Abbruch zur Ausgangsseite zurück', () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    function TestPager() {
      const [selected, setSelected] = useState(0);
      return createElement(SwipeTrack, {
        activeKey: String(selected), onChange: step => setSelected(selected + step),
        panes: ['Vorheriger Termin', 'Aktueller Termin', 'Nächster Termin'].map((name, index) => ({
          key: String(index - 1), position: index - 1 - selected,
          content: createElement('div', null, name, createElement('input', { 'aria-label': name })),
        })),
      });
    }
    try {
      act(() => root.render(createElement(TestPager)));
      const viewport = container.querySelector<HTMLElement>('.swipe-viewport')!;
      const track = container.querySelector<HTMLElement>('.swipe-track')!;
      const source = container.querySelector<HTMLElement>('[data-pane="0"]')!;
      const neighbour = container.querySelector<HTMLElement>('[data-pane="1"]')!;
      Object.defineProperty(viewport, 'clientWidth', { value: 400 });
      source.querySelector('input')!.value = 'Entwurf';
      act(() => {
        touch(source, 'touchstart', 300, 140);
        touch(source, 'touchmove', 245, 140);
      });
      expect(neighbour.textContent).toContain('Nächster Termin');
      expect(track.style.getPropertyValue('--swipe-offset')).toBe('-55px');
      act(() => {
        touch(source, 'touchcancel', 245, 140);
        vi.advanceTimersByTime(200);
      });
      expect(track.style.getPropertyValue('--swipe-offset')).toBe('0px');
      expect(source.getAttribute('aria-hidden')).toBe('false');

      act(() => {
        touch(source, 'touchstart', 305, 140);
        touch(source, 'touchmove', 195, 139);
        touch(source, 'touchend', 195, 139);
        vi.advanceTimersByTime(32);
      });
      expect(source.getAttribute('aria-hidden')).toBe('false');
      act(() => touch(source, 'touchstart', 100, 140));
      expect(neighbour.getAttribute('aria-hidden')).toBe('false');
      act(() => {
        touch(neighbour, 'touchmove', 130, 140);
        touch(neighbour, 'touchcancel', 130, 140);
        vi.advanceTimersByTime(250);
      });
      expect(container.querySelector('[data-pane="1"]')).toBe(neighbour);
      expect(neighbour.getAttribute('aria-hidden')).toBe('false');
      expect(source.querySelector('input')!.value).toBe('Entwurf');
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
