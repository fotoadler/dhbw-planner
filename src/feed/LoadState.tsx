import type { ReactNode } from 'react';
import { FeedMessage } from './FeedForms';

export function LoadState({ loading, error, retry, children }: { loading: boolean; error: string; retry: () => void; children?: ReactNode }) {
  return error ? <div className="feed-panel"><FeedMessage text={error} error /><button type="button" className="feed-button" onClick={retry}>Erneut versuchen</button></div>
    : loading ? <p className="feed-muted feed-loading" role="status">Wird geladen …</p> : <>{children}</>;
}
