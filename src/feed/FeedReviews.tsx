import { useCallback, useState } from 'react';
import type { Application } from '../../functions/src/model';
import { feedCall } from './client';
import { ProofDownload, saveProof } from './CourseProofField';
import { ChannelPhase } from './ChannelPhase';
import { FeedMessage, useFeedAction } from './FeedForms';
import { LoadState } from './LoadState';
import { campusLabel } from './presentation';
import { useResource } from './useResource';

export function FeedReviews({ onReviewed }: { onReviewed?: () => void } = {}) {
  const read = useCallback(() => feedCall('reviews'), []);
  const pending = useResource(true, read);
  return <LoadState loading={!pending.value} error={pending.error} retry={pending.retry}>
    {!pending.value?.length && <p className="feed-muted">Aktuell gibt es keine offenen Kanalanträge.</p>}
    {pending.value?.map(application => <ReviewCard key={application.id} application={application} onDone={() => { pending.retry(); onReviewed?.(); }} />)}
  </LoadState>;
}

function ReviewCard({ application, onDone }: { application: Application; onDone: () => void }) {
  const action = useFeedAction();
  const [comment, setComment] = useState('');
  const decide = (approved: boolean) => void action.perform(async () => {
    await feedCall('review', { id: application.id, approved, comment }); onDone();
  });
  return <div className="feed-panel feed-form"><h3>{application.name}<ChannelPhase phase={application.phase} /></h3><small>{application.email} · {campusLabel(application.campuses)}</small>
    <p>{application.reason}</p>
    {application.proof && <ProofDownload name={application.proof.name} disabled={action.busy} onDownload={() => void action.perform(async () => {
      saveProof(await feedCall('downloadProfileProof', { id: application.id }));
    })} />}
    <label>Rückmeldung (optional)<textarea rows={2} maxLength={350} value={comment} onChange={event => setComment(event.target.value)} /></label>
    <div className="feed-actions"><button className="feed-button feed-primary" disabled={action.busy} type="button" onClick={() => decide(true)}>Freigeben</button>
      <button className="feed-button" disabled={action.busy} type="button" onClick={() => decide(false)}>Ablehnen</button></div>
    <FeedMessage text={action.error} error />
  </div>;
}
