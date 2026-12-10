/**
 * Zurück-Navigation (pure, testbar — ohne Plugin- oder React-Zugriff).
 *
 * Die App hat keine History: Alle Ebenen sind React-State. Diese Funktion
 * entscheidet allein aus dem sichtbaren Zustand, welche Ebene ein Zurück-Druck
 * abbaut. Reihenfolge = Stapelreihenfolge auf dem Bildschirm, von oben nach
 * unten. Ist keine Ebene mehr offen, wird die App beendet.
 *
 * Der Plugin-Teil liegt in useBackButton.ts.
 */

export type Section = 'calendar' | 'dualis' | 'mail' | 'feed' | 'settings';
export type CalendarView = 'day' | 'week' | 'month';
export type DualisPage = 'overview' | 'exams' | 'documents';

export interface BackNavigationState {
  /** Einstellungen liegt über allen Bereichen. */
  showSettings: boolean;
  weekDetailsOpen?: boolean;
  /** Kursdetail (CourseView) innerhalb des Kalenders. */
  selectedBlockKey: string | null;
  section: Section;
  calendarView: CalendarView;
  dualisPage: DualisPage;
  /** Die Dualis-Unterseiten existieren nur in der angemeldeten Ansicht. */
  dualisLoggedIn: boolean;
}

export type BackAction =
  | 'close-settings'
  | 'close-week-details'
  | 'close-course'
  | 'to-calendar'
  | 'to-dualis-overview'
  | 'to-calendar-day'
  | 'exit-app';

export function resolveBackAction(state: BackNavigationState): BackAction {
  if (state.showSettings || state.section === 'settings') return 'close-settings';
  if (state.section === 'calendar' && (state.calendarView === 'week' || state.calendarView === 'month') && state.weekDetailsOpen) return 'close-week-details';
  if (state.section === 'calendar' && state.selectedBlockKey) return 'close-course';
  if (state.section === 'mail' || state.section === 'feed') return 'to-calendar';
  if (state.section === 'dualis') {
    return state.dualisPage !== 'overview' && state.dualisLoggedIn ? 'to-dualis-overview' : 'to-calendar';
  }
  if (state.calendarView === 'week' || state.calendarView === 'month') return 'to-calendar-day';
  return 'exit-app';
}
