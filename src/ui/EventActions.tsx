import { useEffect, useId, useRef } from 'react';
import type { ScheduleEntry } from '../types';
import type { EventMark } from '../schedule/eventMarks';

interface Props {
  entry: ScheduleEntry;
  mark?: EventMark;
  hidden: boolean;
  onMark: (mark: EventMark | '') => void;
  onToggleModule: () => void;
  onClose: () => void;
}

export function EventActions({ entry, mark, hidden, onMark, onToggleModule, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className="event-actions" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientY < rect.top || event.clientX < rect.left || event.clientX > rect.right) onClose();
      }}>
      <h2 id={titleId} className="event-actions__title">{entry.title}</h2>
      {entry.type !== 'exam' && <button type="button" onClick={() => onMark('exam')}>Als Prüfung markieren</button>}
      {entry.type !== 'cancelled' && <button type="button" onClick={() => onMark('cancelled')}>Als ausgefallen markieren</button>}
      {mark && <button type="button" onClick={() => onMark('')}>Markierung zurücksetzen</button>}
      <button type="button" onClick={onToggleModule}>{hidden ? 'Modul einblenden' : 'Modul ausblenden'}</button>
      <button type="button" className="event-actions__cancel" onClick={onClose}>Abbrechen</button>
    </dialog>
  );
}
