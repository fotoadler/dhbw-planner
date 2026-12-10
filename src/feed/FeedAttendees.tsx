import { useCallback, useState } from 'react';
import type { Attendee, Post } from '../../functions/src/model';
import { feedCall } from './client';
import { FeedMessage, useFeedAction } from './FeedForms';
import { LoadState } from './LoadState';
import { useResource } from './useResource';

export function FeedAttendees({ post }: { post: Post }) {
  const load = useCallback(() => feedCall('attendees', { id: post.id, after: null }), [post.id]);
  const initial = useResource(true, load);
  const action = useFeedAction();
  const [following, setFollowing] = useState<{ list: Attendee[]; after: string | null }>();
  const list = following?.list ?? initial.value?.list ?? [];
  const after = following ? following.after : initial.value?.after;
  return <LoadState loading={!initial.value} error={initial.error} retry={initial.retry}>
    <section className="feed-panel feed-form"><h3>{post.title}</h3>{list.length ? list.map((person, index) => <div key={index} className="feed-attendee">
      <strong>{person.name}</strong>{person.contact && <small>{person.contact}</small>}
    </div>) : <p>Für diesen Termin gibt es noch keine Anmeldungen.</p>}
      {after && <button type="button" className="feed-button" disabled={action.busy} onClick={() => void action.perform(async () => {
        const next = await feedCall('attendees', { id: post.id, after });
        setFollowing({ list: [...list, ...next.list], after: next.after });
      })}>Weitere Anmeldungen</button>}
      <FeedMessage text={action.error} error />
    </section>
  </LoadState>;
}
