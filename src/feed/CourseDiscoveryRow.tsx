import type { FeedCourse } from '../../functions/src/model';
import { FeedIcon } from './FeedCards';
import './courseDiscovery.css';

export function CourseDiscoveryRow({ course, bellActive, busy, open, toggleBell }: {
  course: FeedCourse; bellActive: boolean; busy: boolean; open: () => void; toggleBell: () => void;
}) {
  return <section className="feed-course-discovery" aria-label="Mein Kalenderkurs">
    <h3>Mein Kalenderkurs</h3>
    <div className="feed-panel feed-directory">
      <div className="feed-profile-row">
        <button type="button" className="feed-author" onClick={open}>
          <span className="feed-avatar feed-course-avatar" aria-hidden="true"><FeedIcon kind="calendar" /></span>
          <span><strong>{course.name}</strong><small>Mitglied</small></span>
        </button>
        <button type="button" className="feed-icon feed-bell" aria-label={'Mitteilungen für ' + course.name}
          aria-pressed={bellActive} disabled={busy} onClick={toggleBell}>
          <FeedIcon kind={bellActive ? 'bell' : 'bellOff'} />
        </button>
      </div>
    </div>
  </section>;
}
