/**
 * Tagesansicht — die Standardansicht der App.
 *
 * Ziehen nach unten am oberen Rand aktualisiert den Kalender.
 * Die umgebende Kalendernavigation übernimmt horizontale Gesten.
 */

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ScheduleEntry } from '../types';
import { parseYmdKey } from '../lib/berlinTime';
import type { DiningLoadStatus, DiningSnapshot } from '../mensa/model';
import type { DiningSiteProfile } from '../mensa/sites';
import { scheduleModuleKey } from '../schedule/modules';
import { EntryCard } from './EntryCard';
import { MensaSection } from './MensaSection';

const PULL_THRESHOLD = 70;

interface Props {
  entries: ScheduleEntry[];
  hiddenModuleKeys?: Set<string>;
  onEntryActions?: (entry: ScheduleEntry) => void;
  dining: {
    profile: DiningSiteProfile;
    snapshot: DiningSnapshot | null;
    status: DiningLoadStatus;
    error: string | null;
    selectedDay: string;
    /** Studienstandort; entscheidet ueber den Wechsel des Essensstandorts. */
    homeSite?: string;
    onSelectSite?: (site: string) => void;
    selectedFacilityId?: string;
    onSelectFacility?: (id: string) => void;
  } | null;
  onMensaAtBottom: (visible: boolean) => void;
  onSelectEntry: (entry: ScheduleEntry) => void;
  active: boolean;
  selectedDay: string;
  onShowNextWeek: () => void;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
}

export function DayView({
  entries,
  hiddenModuleKeys,
  onEntryActions,
  dining,
  onMensaAtBottom,
  onSelectEntry,
  active,
  selectedDay,
  onShowNextWeek,
  onRefresh,
  refreshing,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const scheduleRef = useRef<HTMLDivElement>(null);
  const hasDining = Boolean(dining);
  const touch = useRef<{ x: number; y: number; pulling: boolean; axis: 'horizontal' | 'vertical' | null } | null>(null);
  const [pull, setPull] = useState(0);
  const { y, m, d } = parseYmdKey(selectedDay);
  const weekday = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  const isWeekendWithoutLectures = entries.length === 0 && (weekday === 0 || weekday === 6);

  const updateMensaAtBottom = useCallback(() => {
    if (!active) return;
    const viewport = scrollRef.current;
    const mensa = viewport?.querySelector('.mensa');
    onMensaAtBottom(Boolean(viewport && mensa &&
      mensa.getBoundingClientRect().top < viewport.getBoundingClientRect().bottom - 1));
  }, [active, onMensaAtBottom]);

  useLayoutEffect(() => {
    updateMensaAtBottom();
    const viewport = scrollRef.current;
    const schedule = scheduleRef.current;
    const observer = hasDining && viewport && schedule && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(updateMensaAtBottom) : null;
    if (observer && viewport && schedule) {
      observer.observe(viewport);
      observer.observe(schedule);
    }
    return () => {
      observer?.disconnect();
      if (active) onMensaAtBottom(false);
    };
  }, [active, hasDining, onMensaAtBottom, updateMensaAtBottom]);

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) { touch.current = null; setPull(0); return; }
    const t = e.touches[0];
    touch.current = {
      x: t.clientX,
      y: t.clientY,
      pulling: (scrollRef.current?.scrollTop ?? 0) <= 0,
      axis: null,
    };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!touch.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dy = t.clientY - touch.current.y;
    const dx = t.clientX - touch.current.x;
    if (!touch.current.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= 8) {
      touch.current.axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
    }
    if (touch.current.axis !== 'vertical') return;
    if (touch.current.pulling && dy > 0 && Math.abs(dy) > Math.abs(dx) && !refreshing) {
      setPull(Math.min(dy * 0.4, 90)); // gedämpfter Zug
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touch.current) return;
    const t = e.changedTouches[0];
    const dy = t.clientY - touch.current.y;
    if (touch.current.axis === 'vertical' && touch.current.pulling && dy >= PULL_THRESHOLD && !refreshing) {
      void onRefresh();
    }
    setPull(0);
    touch.current = null;
  };

  return (
    <div
      className={`dayview dayview--calendar${hasDining ? ' dayview--mensa' : ''}`}
      ref={scrollRef}
      onScroll={hasDining ? updateMensaAtBottom : undefined}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={() => { touch.current = null; setPull(0); }}
    >
      <div className="dayview__schedule" ref={scheduleRef}>
        <div
          className={`dayview__pull${refreshing ? ' is-refreshing' : ''}`}
          style={{ height: refreshing ? 36 : pull }}
        >
          <span className="spinner" />
        </div>
        {entries.length === 0 ? (
          <div className="dayview__empty">
            <p role="status">Keine Termine</p>
            {isWeekendWithoutLectures && (
              <button type="button" className="dayview__next-week" onClick={onShowNextWeek}>
                Zur nächsten Woche
              </button>
            )}
          </div>
        ) : (
          entries.map((e, i) => (
            <EntryCard
              key={`${e.start.toISOString()}-${i}`}
              entry={e}
              hidden={hiddenModuleKeys?.has(scheduleModuleKey(e))}
              onSelect={onSelectEntry}
              onEntryActions={onEntryActions}
            />
          ))
        )}
      </div>
      {dining && <MensaSection {...dining} />}
    </div>
  );
}
