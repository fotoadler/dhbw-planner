import { useEffect, useState } from 'react';
import type { MultiFactorResolver } from 'firebase/auth';
import { POST_REPORT_REASONS, type SafetyTarget } from '../../functions/src/model';
import { FEEDBACK_EMAIL } from '../lib/projectLinks';
import { feedCall } from './client';
import { FeedMessage, useFeedAction } from './FeedForms';
import { LoadState } from './LoadState';
import { clearFeedAccountCache } from './usePosts';
import { useResource } from './useResource';
import { removeFeedPushDevice } from './useFeedNotifications';

export const PORTAL_ORIGIN = 'https://dhbw-planner.web.app';
export const DELETE_ACCOUNT_PATH = '/konto-loeschen';
export const COMMUNITY_RULES_PATH = '/regeln';

export function CommunityRules() {
  return <>
    <p>Der Campus-Feed ist für den Austausch rund um die DHBW bestimmt.</p>
    <ul>
      <li>Veröffentliche eigene oder zur Veröffentlichung freigegebene Inhalte. Respektiere Rechte Dritter und gib keine privaten Daten ohne Zustimmung weiter.</li>
      <li>Belästigung, Hass, Drohungen, sexuelle Ausbeutung, rechtswidrige Inhalte, Täuschung und Spam sind unzulässig.</li>
      <li>Nutze „Melden“, wenn Inhalte oder Kanäle gegen diese Regeln verstoßen. Über „Blockieren“ kannst du Inhalte eines Kanals oder veröffentlichenden Kontos für dich ausblenden.</li>
      <li>Die Plattformverwaltung prüft Meldungen und kann Inhalte oder Veröffentlichungsrechte sperren.</li>
    </ul>
    <p>Die Plattformverwaltung erreichst du unter <a href={'mailto:' + FEEDBACK_EMAIL}>{FEEDBACK_EMAIL}</a>.</p>
  </>;
}

export function PublishingRules({ accepted, refresh, portal, children }: {
  accepted?: boolean; refresh: () => Promise<void>; portal?: boolean; children: React.ReactNode;
}) {
  const action = useFeedAction();
  if (accepted) return <>{children}</>;
  return <div className="feed-panel feed-form">
    <h3>Community-Regeln</h3>
    <p>Bestätige die Regeln, bevor du deinen ersten Beitrag veröffentlichst.</p>
    <a href={(portal ? '' : PORTAL_ORIGIN) + COMMUNITY_RULES_PATH} target="_blank" rel="noreferrer">Community-Regeln lesen</a>
    <button className="feed-button feed-primary" type="button" disabled={action.busy} onClick={() => void action.perform(async () => {
      await feedCall('acceptCommunityRules');
      await refresh();
    })}>Regeln akzeptieren</button>
    <FeedMessage text={action.error} error />
  </div>;
}

export function DeleteAccountForm({ uid, onDone }: { uid: string; onDone: () => void }) {
  const action = useFeedAction();
  const [confirmed, confirm] = useState(false);
  const [reauth, setReauth] = useState<boolean>();
  const [factor, setFactor] = useState<MultiFactorResolver | null>(null);
  useEffect(() => {
    let active = true;
    void import('./firebase').then(auth => auth.recentFeedSignIn(uid)).then(recent => {
      if (active) setReauth(!recent);
    }).catch(() => { if (active) setReauth(true); });
    return () => { active = false; };
  }, [uid]);
  const deleteAccount = async () => {
    await feedCall('deleteAccount', { confirmed: true });
    clearFeedAccountCache(uid);
    await removeFeedPushDevice(uid).catch(() => {});
    await (await import('./firebase')).accountLogout();
    onDone();
  };
  return <form className="feed-form" onSubmit={event => {
    event.preventDefault();
    if (!confirmed || reauth === undefined) return;
    const data = new FormData(event.currentTarget);
    void action.perform(async () => {
      const auth = await import('./firebase');
      if (factor) {
        const verified = await auth.finishTotp(factor, String(data.get('code') ?? '').trim());
        if (verified.user.uid !== uid) throw new Error('Die Anmeldung hat sich geändert.');
        await verified.user.getIdToken(true);
      } else if (reauth || !(await auth.recentFeedSignIn(uid))) {
        if (!reauth) { setReauth(true); return; }
        const challenge = await auth.reauthenticateFeedAccount(String(data.get('password') ?? ''));
        if (challenge) { setFactor(challenge); return; }
      }
      await deleteAccount();
    });
  }}>
    <p>Dein privates Konto, deine Anträge, Abos und eigenen Beiträge werden dauerhaft gelöscht. Von dir allein verwaltete Kanäle werden entfernt. Gemeinsame Kanäle können für die übrigen Mitglieder erhalten bleiben.</p>
    <fieldset disabled={action.busy}>
      {factor ? <label>Authenticator-Code<input name="code" autoComplete="one-time-code" inputMode="numeric" required pattern="[0-9]{6}" /></label>
        : reauth && <label>Aktuelles Passwort<input name="password" type="password" autoComplete="current-password" required /></label>}
      <label className="feed-check"><input type="checkbox" checked={confirmed} onChange={event => confirm(event.target.checked)} /> Ich möchte mein Konto dauerhaft löschen.</label>
      <button className="feed-button feed-danger" type="submit" disabled={!confirmed || reauth === undefined}>{factor ? 'Code bestätigen und Konto löschen' : 'Konto dauerhaft löschen'}</button>
    </fieldset>
    <FeedMessage text={action.error} error />
  </form>;
}

export function SubjectReportForm({ target, onDone }: { target: SafetyTarget; onDone: () => void }) {
  const action = useFeedAction();
  return <form className="feed-form" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void action.perform(async () => {
      await feedCall('reportSubject', { target, reason: data.get('reason'), detail: data.get('detail') });
      onDone();
    });
  }}>
    <fieldset disabled={action.busy}>
      <label>Meldegrund<select name="reason">{Object.entries(POST_REPORT_REASONS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label>Ergänzung<textarea name="detail" maxLength={350} rows={3} /></label>
      <button className="feed-button feed-primary" type="submit">Meldung senden</button>
    </fieldset>
    <FeedMessage text={action.error} error />
  </form>;
}

export function SubjectBlockForm({ target, onDone, onCancel }: { target: SafetyTarget; onDone: () => void; onCancel: () => void }) {
  const action = useFeedAction();
  return <div className="feed-form">
    <p>{target.kind === 'channel' ? 'Beiträge dieses Kanals werden dir ausgeblendet. Du entfolgst dem Kanal.' : 'Beiträge dieses veröffentlichenden Kontos werden dir ausgeblendet.'}</p>
    <div className="feed-actions">
      <button className="feed-button" type="button" onClick={onCancel}>Abbrechen</button>
      <button className="feed-button feed-danger" type="button" disabled={action.busy} onClick={() => void action.perform(async () => {
        await feedCall('blockSubject', { target });
        onDone();
      })}>Blockieren</button>
    </div>
    <FeedMessage text={action.error} error />
  </div>;
}

const getBlocks = () => feedCall('blockedSubjects');
export function BlockedSubjects({ onChanged }: { onChanged: () => void }) {
  const list = useResource(true, getBlocks);
  const action = useFeedAction();
  return <LoadState loading={!list.value} error={list.error} retry={list.retry}>
    <div className="feed-form">
      {!list.value?.length && <p>Du hast keine Kanäle oder Konten blockiert.</p>}
      {list.value?.map(item => <div key={item.key} className="feed-actions">
        <span>{item.name}</span>
        <button className="feed-button" type="button" disabled={action.busy} onClick={() => void action.perform(async () => {
          await feedCall('unblockSubject', { key: item.key });
          list.retry();
          onChanged();
        })}>Blockierung aufheben</button>
      </div>)}
      <FeedMessage text={action.error} error />
    </div>
  </LoadState>;
}
