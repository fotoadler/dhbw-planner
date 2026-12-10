import { useCallback, useState } from 'react';
import { CAMPUS_NAMES, type CourseApplication } from '../../functions/src/model';
import { feedCall } from './client';
import { ProofDownload, saveProof } from './CourseProofField';
import { FeedMessage, useFeedAction } from './FeedForms';
import { LoadState } from './LoadState';
import { useResource } from './useResource';
import './courseRequests.css';

export function FeedCourseReviews({ reviewerId, onReviewed }: { reviewerId?: string; onReviewed: (own: boolean) => void }) {
  const read = useCallback(() => feedCall('courseReviews'), []);
  const queue = useResource(true, read);
  return <LoadState loading={!queue.value} error={queue.error} retry={queue.retry}>
    {!queue.value?.length && <p className="feed-muted">Keine offenen Kursanträge.</p>}
    {queue.value?.map(item => <Review key={item.id} item={item} own={item.id === reviewerId} onReviewed={() => {
      queue.retry();
      onReviewed(item.id === reviewerId);
    }} />)}
  </LoadState>;
}

function Review({ item, own, onReviewed }: { item: CourseApplication & { id: string }; own: boolean; onReviewed: () => void }) {
  const [keys, setKeys] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [comment, setComment] = useState('');
  const action = useFeedAction();
  const decide = (approvedKeys: string[]) => void action.perform(async () => {
    await feedCall('reviewCourses', { uid: item.id, approvedKeys, comment });
    onReviewed();
  });
  return <div className="feed-panel feed-form">
    <h3>{item.name}</h3><small>{item.email}</small><p>{item.reason}</p>
    {item.proof && <ProofDownload name={item.proof.name} disabled={action.busy} onDownload={() => void action.perform(async () => {
      saveProof(await feedCall('downloadCourseProof', { uid: item.id }));
    })} />}
    <label className="team-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
      {own ? 'Selbstfreigabe als Plattform-Admin bestätigen' : 'Dienstliche Identität und Kurszuständigkeit geprüft'}</label>
    <div className="feed-course-options">{item.courses.map(course => <label key={course.key}>
      <input type="checkbox" checked={keys.includes(course.key)} onChange={event => setKeys(event.target.checked
        ? [...keys, course.key] : keys.filter(key => key !== course.key))} />
      {course.name} · {course.degree} · {CAMPUS_NAMES[course.site]}
    </label>)}</div>
    <label>Rückmeldung<textarea rows={2} maxLength={350} value={comment} onChange={event => setComment(event.target.value)} /></label>
    <div className="feed-actions">
      <button type="button" className="feed-button feed-primary" disabled={!confirmed || !keys.length || action.busy}
        onClick={() => decide(keys)}>Gewählte Kurse freigeben</button>
      <button type="button" className="feed-button" disabled={action.busy} onClick={() => decide([])}>Ablehnen</button>
    </div>
    <FeedMessage text={action.error} error />
  </div>;
}
