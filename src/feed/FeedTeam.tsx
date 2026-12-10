import { useCallback, useEffect, useState } from 'react';
import type { ProfileMember, ProfileTransfer } from '../../functions/src/model';
import { feedCall } from './client';
import { FeedMessage, useFeedAction } from './FeedForms';
import { LoadState } from './LoadState';
import { useResource } from './useResource';

export function FeedTeam({ profileId, verified, platform = false, requestLabel = 'Mitwirkung beantragen', onChanged }: {
  profileId: string; verified: boolean; platform?: boolean; requestLabel?: string; onChanged: () => void;
}) {
  const read = useCallback(() => feedCall('profileTeam', { id: profileId, includeMembers: false }), [profileId]);
  const team = useResource(verified, read);
  const action = useFeedAction();
  const [reason, setReason] = useState('');
  const [offer, setOffer] = useState<{ uid: string; email: string }>();
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [older, setOlder] = useState<{ list: ProfileMember[]; after: string | null }>();
  const memberRead = useCallback(() => feedCall('searchMembers', { id: profileId, query: debounced }), [profileId, debounced]);
  const readRoster = useCallback(() => feedCall('channelMembers', { id: profileId }), [profileId]);
  const manages = team.value?.role === 'owner' || team.value?.role === 'manager';
  const roster = useResource(manages, readRoster);
  const searching = manages && query.trim().length >= 2;
  const members = useResource(searching && query.trim() === debounced, memberRead);
  const after = older ? older.after : roster.value?.after;
  const people = searching ? members.value : [...(roster.value?.list ?? []), ...(older?.list ?? [])];
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 360);
    return () => window.clearTimeout(timer);
  }, [query]);
  const refreshTeam = () => {
    setOffer(undefined);
    team.retry();
    roster.retry();
    setOlder(undefined);
    if (searching) members.retry();
    onChanged();
  };
  const change = (work: () => Promise<unknown>, text: string) => void action.perform(async () => {
    await work();
    setNotice(text);
    refreshTeam();
  });
  if (!verified) return <p>Bestätige die E-Mail-Adresse deines persönlichen Kontos, um eine Mitwirkung zu beantragen.</p>;
  const current = team.value;

  return <div className="feed-form">
    <FeedMessage text={notice} /><FeedMessage text={action.error} error />
    <LoadState loading={!current} error={team.error} retry={team.retry}>
      {current && (manages ? <>
        {!platform && <><h3>Mitwirkungsanträge</h3>
        {!current.requests.length && <p className="feed-muted">Keine offenen Anträge.</p>}
        {current.requests.map(request => <div className="feed-panel" key={request.uid}>
          <strong>{request.name || request.email}</strong>{request.name && <small>{request.email}</small>}<p>{request.reason}</p>
          <label className="team-check"><input type="checkbox" checked disabled />Beiträge schreiben</label>
          <div className="feed-actions">
            <button type="button" className="feed-button feed-primary" disabled={action.busy} onClick={() => change(
              () => feedCall('decideMembership', { id: profileId, uid: request.uid, approved: true }), 'Mitwirkung freigegeben')}>Freigeben</button>
            <button type="button" className="feed-button" disabled={action.busy} onClick={() => change(
              () => feedCall('decideMembership', { id: profileId, uid: request.uid, approved: false }), 'Antrag abgelehnt')}>Ablehnen</button>
          </div>
        </div>)}</>}
        <h3>Mitglieder</h3>
        <details>
          <summary className="feed-button">Bearbeiter hinzufügen</summary>
          <form className="feed-form feed-member-add" onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            const address = String(new FormData(form).get('email') ?? '').trim();
            void action.perform(async () => {
              const result = await feedCall('addChannelEditor', { id: profileId, email: address });
              setNotice(result.added ? 'Bearbeiter hinzugefügt.' : 'Dieses Konto hat bereits Zugriff auf den Kanal.');
              if (result.added) {
                form.reset();
                refreshTeam();
              }
            });
          }}>
            <label>E-Mail-Adresse des Kontos<input name="email" type="email" maxLength={254} autoComplete="off" required /></label>
            {platform && <p className="feed-muted">Für diesen Kanal können aktive Plattform-Admins Schreibrechte erhalten.</p>}
            <button className="feed-button feed-primary" type="submit" disabled={action.busy}>Schreibrechte vergeben</button>
          </form>
        </details>
        <label>Mitglieder suchen<input type="search" placeholder="Name oder E-Mail" value={query} maxLength={100}
          onChange={event => setQuery(event.target.value)} /></label>
        {searching && <LoadState loading={!members.value} error={members.error} retry={members.retry}>
          {!members.value?.length && <p className="feed-muted">Keine Treffer.</p>}
        </LoadState>}
        {!searching && <LoadState loading={!roster.value} error={roster.error} retry={roster.retry}>
          {!people?.length && <p className="feed-muted">Es gibt noch keine Bearbeiter.</p>}
        </LoadState>}
        {people?.map(person => <div className="feed-panel" key={person.uid}>
          <strong>{person.name || person.email || 'Mitwirkendes Konto'}</strong>{person.name && person.email && <small>{person.email}</small>}
          <small>{person.role === 'manager' ? 'Beiträge schreiben und Mitglieder verwalten' : 'Beiträge schreiben'}</small>
          {current.role === 'owner' && !platform && <label className="team-check"><input type="checkbox" checked={person.role === 'manager'}
            disabled={action.busy} onChange={event => {
              const role = event.target.checked ? 'manager' : 'writer';
              change(() => feedCall('changeMember', { id: profileId, uid: person.uid, role }), 'Rechte aktualisiert');
            }} />Mitglieder verwalten</label>}
          <div className="feed-actions">
            {(current.role === 'owner' || person.role === 'writer') && <button type="button" className="feed-button" disabled={action.busy}
              onClick={() => change(() => feedCall('changeMember', { id: profileId, uid: person.uid, role: 'remove' }), 'Schreibrechte entzogen')}>Zugang entziehen</button>}
            {current.role === 'owner' && !platform && <button type="button" className="feed-button" disabled={action.busy}
              onClick={() => setOffer(person)}>Kanal übergeben</button>}
          </div>
        </div>)}
        {!searching && after && <button type="button" className="feed-button" disabled={action.busy} onClick={() => void action.perform(async () => {
          const page = await feedCall('channelMembers', { id: profileId, after });
          setOlder(previous => ({ list: [...(previous?.list ?? []), ...page.list], after: page.after }));
        })}>Weitere Mitglieder</button>}
        {!platform && current.transfer && <div className="feed-panel">
          <p>Die Übergabe an {current.transfer.targetEmail} wartet auf Annahme.</p>
          {current.role === 'owner' && <button type="button" className="feed-button" disabled={action.busy}
            onClick={() => change(() => feedCall('offerTransfer', { id: profileId, uid: '' }), 'Übergabe zurückgezogen')}>Übergabe zurückziehen</button>}
        </div>}
        {offer && <div className="feed-panel">
          <p>Kanal an {offer.email || 'dieses Mitglied'} übergeben? Bis zur Annahme bleibst du Inhaber.</p>
          <div className="feed-actions">
            <button type="button" className="feed-button" onClick={() => setOffer(undefined)}>Abbrechen</button>
            <button type="button" className="feed-button feed-primary" disabled={action.busy}
              onClick={() => change(() => feedCall('offerTransfer', { id: profileId, uid: offer.uid }), 'Übergabe angeboten')}>Übergabe anbieten</button>
          </div>
        </div>}
      </> : current.role ? <p>Du kannst Beiträge für diesen Kanal schreiben.</p>
        : current.ownRequest === 'pending' ? <p>Dein Antrag wartet auf eine Entscheidung der Kanalverwaltung.</p>
        : <form className="feed-form" onSubmit={event => {
          event.preventDefault();
          change(() => feedCall('requestMembership', { id: profileId, reason: reason.trim() }), 'Antrag eingereicht');
        }}>
          {current.ownRequest === 'declined' && <p>Dein vorheriger Antrag wurde abgelehnt.</p>}
          <label>Warum möchtest du mitwirken?<textarea required maxLength={500} rows={3}
            value={reason} onChange={event => setReason(event.target.value)} /></label>
          <button type="submit" className="feed-button feed-primary" disabled={action.busy || !reason.trim()}>{requestLabel}</button>
        </form>)}
    </LoadState>
  </div>;
}

export function FeedTransferOffer({ transfer, onChanged }: { transfer: ProfileTransfer; onChanged: () => void }) {
  const action = useFeedAction();
  const resolve = (accept: boolean) => void action.perform(async () => {
    await feedCall('resolveTransfer', { id: transfer.profileId, accept });
    onChanged();
  });
  return <div className="feed-panel feed-form">
    <strong>Übergabe von {transfer.name}</strong>
    <p>Wenn du annimmst, wirst du Inhaber dieses Kanals.</p>
    <div className="feed-actions">
      <button className="feed-button feed-primary" type="button" disabled={action.busy} onClick={() => resolve(true)}>Annehmen</button>
      <button className="feed-button" type="button" disabled={action.busy} onClick={() => resolve(false)}>Ablehnen</button>
    </div>
    <FeedMessage text={action.error} error />
  </div>;
}
