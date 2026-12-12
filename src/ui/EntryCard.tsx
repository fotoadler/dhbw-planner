import { ScheduleEntry } from '../types';
import { formatTime, isAllDayEntry, isDeadlineEntry } from '../lib/berlinTime';
import { canMarkCalendarEvent } from '../schedule/eventMarks';
import { useLongPress } from './gestures/useLongPress';

const ENTRY_TYPE_LABEL: Partial<Record<ScheduleEntry['type'], string>> = {
  exam: 'Prüfung',
  online: 'Online',
  cancelled: 'Entfällt',
  holiday: 'Feiertag',
  campus: 'Campus-Termin',
};

export function entryBadge(entry: ScheduleEntry): string | undefined {
  return isDeadlineEntry(entry) ? 'Deadline' : ENTRY_TYPE_LABEL[entry.type];
}

export function entryTimeParts(entry: ScheduleEntry): { start?: string; end?: string } {
  if (isAllDayEntry(entry)) return { end: 'Ganztägig' };
  const duration = entry.end.getTime() - entry.start.getTime();
  const start = formatTime(entry.start);
  if (duration <= 0 || (duration <= 30 * 60_000 && isDeadlineEntry(entry))) return { start };
  return { start, end: formatTime(entry.end) };
}

interface Props {
  entry: ScheduleEntry;
  hidden?: boolean;
  onSelect?: (entry: ScheduleEntry) => void;
  onEntryActions?: (entry: ScheduleEntry) => void;
}

export function EntryCard({ entry, hidden, onSelect, onEntryActions }: Props) {
  const badge = entryBadge(entry);
  const { start, end } = entryTimeParts(entry);
  const lecturers = entry.lecturers.join(', ');
  const { consumeClick, ...longPressHandlers } = useLongPress(onEntryActions && canMarkCalendarEvent(entry) ? () => onEntryActions(entry) : undefined);

  const content = (
    <>
      <div className="entry__time">
        {start && <span className="entry__start">{start}</span>}
        {end && <span className="entry__end">{end}</span>}
      </div>
      <div className="entry__main">
        <h3 className="entry__title">
          {entry.title}
          {badge && <span className="entry__badge">{badge}</span>}
          {hidden && <span className="entry__badge entry__badge--muted">Ausgeblendet</span>}
        </h3>
        {lecturers && <p className="entry__lecturers">{lecturers}</p>}
        {entry.rooms.length > 0 && <p className="entry__meta">{entry.rooms.join(', ')}</p>}
        {entry.extra && <p className="entry__meta">{entry.extra}</p>}
      </div>
    </>
  );

  const cardStyle = hidden ? { opacity: 0.55, filter: 'grayscale(0.3)' } : undefined;

  if (onSelect) {
    return (
      <button
        type="button"
        className={`entry entry--${entry.type} entry--button${hidden ? ' is-hidden-module' : ''}`}
        style={cardStyle}
        onClick={() => {
          if (consumeClick()) return;
          onSelect(entry);
        }}
        {...longPressHandlers}
        aria-label={`${entry.title} öffnen${hidden ? ' (ausgeblendet)' : ''}`}
      >
        {content}
      </button>
    );
  }

  return (
    <article className={`entry entry--${entry.type}${hidden ? ' is-hidden-module' : ''}`} style={cardStyle}>
      {content}
    </article>
  );
}
