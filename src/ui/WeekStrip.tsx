/** Kompakte Tagesleiste mit einer mitlaufenden Auswahlmarkierung. */
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { addDaysYmd, parseYmdKey, ymdKey } from '../lib/berlinTime';
import { isPlanDay } from './weekLayout';

const WEEKDAY_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

interface Props {
  monday: string;
  selected: string;
  previous?: string;
  next?: string;
  today: string;
  busyDays: Set<string>;
  scheduledDays?: Set<string>;
  onSelect: (day: string) => void;
  onWeekChange: (monday: string) => void;
}

export interface WeekStripMotion {
  move: (offset: number, width: number) => void;
}

export const WeekStrip = forwardRef<WeekStripMotion, Props>(function WeekStrip(
  { monday, selected, previous, next, today, busyDays, scheduledDays, onSelect, onWeekChange }, ref,
) {
  const viewport = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ width: number; offset: number } | null>(null);

  const position = (key: string | undefined) => {
    if (!key) return null;
    const button = viewport.current?.querySelector<HTMLButtonElement>(`[data-strip-day="${key}"]`);
    if (!button) return null;
    const row = button.parentElement!;
    return { x: button.offsetLeft, width: button.offsetWidth, page: Number(row.dataset.position) };
  };

  const draw = (offset: number, width: number) => {
    const pill = indicator.current;
    if (!pill || !track.current) return;
    const from = position(selected);
    if (!from) return;
    const to = offset ? position(offset > 0 ? previous : next) : from;
    const fraction = to && width ? Math.min(1, Math.abs(offset) / width) : 0;
    const shift = to && to.page !== from.page ? offset : 0;
    const dayX = to ? from.x + (to.x + to.page * width - from.x) * fraction + shift : from.x;
    const dayWidth = to ? from.width + (to.width - from.width) * fraction : from.width;
    pill.style.transform = `translateX(${dayX}px)`;
    pill.style.width = `${dayWidth}px`;
    track.current.style.transform = `translateX(${shift}px)`;
  };

  useImperativeHandle(ref, () => ({
    move(offset, width) {
      drag.current = offset ? { offset, width } : null;
      draw(offset, width);
    },
  }));

  const layout = useRef<() => void>(() => {});
  layout.current = () => {
    const root = viewport.current;
    if (root) draw(drag.current?.offset ?? 0, root.clientWidth);
  };

  useLayoutEffect(() => {
    const root = viewport.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => layout.current());
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    // Swipes position the marker during the gesture; taps commit with the text.
    drag.current = null;
    layout.current();
  }, [selected, monday]);
  useLayoutEffect(() => { layout.current(); }, [scheduledDays, busyDays, today]);

  const shiftWeek = (delta: number) => onWeekChange(ymdKey(addDaysYmd(parseYmdKey(monday), delta * 7)));

  return <nav className="weekstrip" aria-label="Tag auswählen">
    <div className="weekstrip__viewport" ref={viewport}>
      <span className="weekstrip__indicator" ref={indicator} aria-hidden="true" />
      <div className="weekstrip__track" ref={track}>
        {(previous && next ? [-1, 0, 1] : [0]).map(step => {
          const date = addDaysYmd(parseYmdKey(monday), step * 7);
          const days = Array.from({ length: 7 }, (_, weekdayIndex) => ({
            key: ymdKey(addDaysYmd(date, weekdayIndex)), weekdayIndex,
          })).filter(({ key }) => isPlanDay(key, today, scheduledDays) || busyDays.has(key) || key === selected);
          return <div className="weekstrip__row" key={ymdKey(date)} data-position={step}
            aria-hidden={step !== 0} style={{ '--strip-position': step } as CSSProperties}
            ref={node => { if (node) node.inert = step !== 0; }}>
            <button type="button" className="weekstrip__arrow" aria-label="Vorherige Woche" onClick={() => shiftWeek(-1)}>‹</button>
            {days.map(({ key, weekdayIndex }) => <button type="button" key={key}
              data-strip-day={key} aria-current={key === selected ? 'date' : undefined}
              className={['weekstrip__day', key === selected && 'is-selected', key === today && 'is-today'].filter(Boolean).join(' ')}
              onClick={() => onSelect(key)}>
              <span className="weekstrip__wd">{WEEKDAY_SHORT[weekdayIndex]}</span>
              <span className="weekstrip__num">{parseYmdKey(key).d}</span>
              <span className={`weekstrip__dot${busyDays.has(key) ? ' is-busy' : ''}`} />
            </button>)}
            <button type="button" className="weekstrip__arrow" aria-label="Nächste Woche" onClick={() => shiftWeek(1)}>›</button>
          </div>;
        })}
      </div>
    </div>
  </nav>;
});
