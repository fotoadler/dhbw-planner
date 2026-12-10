import type { PostDraft, Profile } from '../../functions/src/model';
import { buildPushPreview, normalizePushText, PUSH_TEASER_LIMIT, pushTextLength } from '../../functions/src/pushPreview';
import { FeedIcon } from './FeedCards';
import './pushPreview.css';

export function PushPreview({ formId, profile, draft, teaser, onChange }: {
  formId: string;
  profile?: Pick<Profile, 'name' | 'handle'>;
  draft: Pick<PostDraft, 'kind' | 'title' | 'text'>;
  teaser: string;
  onChange: (value: string) => void;
}) {
  const suggested = buildPushPreview(profile, draft);
  const count = pushTextLength(normalizePushText(teaser));
  const tooLong = count > PUSH_TEASER_LIMIT;
  const preview = buildPushPreview(profile, draft, teaser);
  const inputId = formId + '-push-teaser';
  const captionId = inputId + '-caption';

  return <section className="feed-push-preview" aria-labelledby={captionId}>
    <h3 id={captionId}>Push-Vorschau</h3>
    <div className="feed-push-preview-input">
      <label htmlFor={inputId}>Push-Teaser</label>
      <small id={inputId + '-count'} data-over-limit={tooLong || undefined}>
        {count} / {PUSH_TEASER_LIMIT} Zeichen
      </small>
      <input id={inputId} name="pushTeaser" type="text" value={teaser} placeholder={suggested.body}
        autoComplete="off" aria-invalid={tooLong || undefined}
        aria-describedby={inputId + '-count' + (tooLong ? ' ' + inputId + '-error' : '')}
        onChange={event => onChange(event.target.value)} />
    </div>
    {tooLong ? <p className="feed-error" role="alert" id={inputId + '-error'}>Kürze den Push-Teaser auf {PUSH_TEASER_LIMIT} Zeichen.</p>
      : <div className="feed-push-notification">
        <span className="feed-push-app"><FeedIcon kind="bell" />DHBW Planner</span>
        <strong>{preview.title}</strong>
        <span>{preview.body}</span>
      </div>}
  </section>;
}
