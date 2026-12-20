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
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const title = titleRef.current;
    // Set native autofocus before opening so the dialog starts on its heading.
    title?.setAttribute('autofocus', '');
    dialog.showModal();
    if (title && document.activeElement !== title) title.focus({ preventScroll: true });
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
      <h2 ref={titleRef} id={titleId} className="event-actions__title" tabIndex={-1}>{entry.title}</h2>
      {entry.type !== 'exam' && <button type="button" onClick={() => onMark('exam')}>Als Prüfung markieren</button>}
      {entry.type !== 'online' && <button type="button" onClick={() => onMark('online')}>Als Onlinetermin markieren</button>}
      {entry.type !== 'cancelled' && <button type="button" onClick={() => onMark('cancelled')}>Als ausgefallen markieren</button>}
      {mark && <button type="button" onClick={() => onMark('')}>Markierung zurücksetzen</button>}
      <button type="button" onClick={onToggleModule}>{hidden ? 'Modul einblenden' : 'Modul ausblenden'}</button>
      <button type="button" className="event-actions__cancel" onClick={onClose}>Abbrechen</button>
    </dialog>
  );
}
