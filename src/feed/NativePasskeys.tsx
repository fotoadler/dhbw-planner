import { useState } from 'react';
import { FeedMessage, useFeedAction } from './FeedForms';
import { nativeFeedAccountAvailable, performNativePasskey } from './nativeFeedAccount';

export function NativePasskeySetup({ onDone, confirmed }: { onDone: () => void; confirmed: boolean }) {
  const action = useFeedAction();
  const [saved, setSaved] = useState(false);
  return <div className="feed-form">
    {confirmed && <p>Deine E-Mail-Adresse ist bestätigt.</p>}
    {saved ? <FeedMessage text="Passkey eingerichtet." /> : nativeFeedAccountAvailable ? <>
      <p>Melde dich künftig mit Gesichtserkennung, Fingerabdruck oder deiner Geräte-PIN an.</p>
      <button type="button" className="feed-button feed-primary" disabled={action.busy}
        onClick={() => void action.perform(async () => {
          if (await performNativePasskey('register')) setSaved(true);
        })}>
        {action.busy ? 'Passkey wird eingerichtet …' : 'Passkey einrichten'}
      </button>
    </> : <p>Passkeys sind auf diesem Gerät nicht verfügbar.</p>}
    <FeedMessage text={action.error} error />
    <button type="button" className="feed-button" disabled={action.busy} onClick={onDone}>
      {saved || !nativeFeedAccountAvailable ? 'Fertig' : confirmed ? 'Später' : 'Zurück'}
    </button>
  </div>;
}

export function NativePasskeyLogin({ onDone }: { onDone: () => Promise<void> }) {
  const action = useFeedAction();
  return <div className="feed-form">
    <button type="button" className="feed-button feed-primary" disabled={action.busy}
      onClick={() => void action.perform(async () => {
        if (await performNativePasskey('login')) await onDone();
      })}>
      {action.busy ? 'Passkey wird geprüft …' : 'Mit Passkey anmelden'}
    </button>
    <FeedMessage text={action.error} error />
  </div>;
}
