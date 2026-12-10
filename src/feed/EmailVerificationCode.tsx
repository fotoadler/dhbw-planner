import { useEffect, useId, useState } from 'react';
import { FeedMessage, useFeedAction } from './FeedForms';
import type { CampusFeedAccount } from './useCampusFeed';
import { nativeFeedAccountAvailable, pasteNativeCode } from './nativeFeedAccount';
import { pastedVerificationCode } from './verificationCodeInput';
import './emailVerificationCode.css';

export type VerificationAccount = Pick<CampusFeedAccount,
  'identity' | 'refresh' | 'sendVerification' | 'confirmVerification' | 'verificationDelivery'>;

export function EmailVerificationCode({ account, formal = false, onVerified }: {
  account: VerificationAccount; formal?: boolean; onVerified?: () => void;
}) {
  const [code, setCode] = useState('');
  const [pasting, setPasting] = useState(false);
  const [now, setNow] = useState(Date.now);
  const labelId = useId();
  const instructionsId = useId();
  const action = useFeedAction();
  const identity = account.identity;
  const delivery = account.verificationDelivery;
  const resendAfter = delivery?.resendAfter ?? 0;
  const wait = Math.max(0, Math.ceil((resendAfter - now) / 1000));

  useEffect(() => {
    if (!resendAfter || resendAfter <= Date.now()) return;
    setNow(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendAfter) window.clearInterval(timer);
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [resendAfter]);

  if (!identity || identity.anonymous) return null;
  const sending = delivery?.status === 'sending';
  const verifyCode = (value: string) => {
    if (value.length !== 6) return;
    void action.perform(async () => {
      await account.confirmVerification(identity.uid, value);
      onVerified?.();
    });
  };
  const acceptCode = (next: string) => {
    setCode(next);
    action.setError('');
    if (next !== code) verifyCode(next);
  };
  const paste = (text: string) => {
    const next = pastedVerificationCode(text);
    if (next) acceptCode(next);
    else action.setError('Kopiere zuerst den sechsstelligen Code aus der E-Mail.');
  };
  const verifyLink = () => void action.perform(async () => {
    if (!await (await import('./firebase')).refreshIdentity()) {
      action.setError('Öffne zuerst den Bestätigungslink.');
      return;
    }
    await account.refresh();
    onVerified?.();
  });
  const requestLink = () => {
    action.setError('');
    void account.sendVerification(identity.uid, true);
  };

  if (delivery?.channel === 'link') return <div className="feed-form">
    <p role="status">{sending ? 'Bestätigungslink wird gesendet …' : <>
      {formal ? 'Öffnen Sie' : 'Öffne'} den Bestätigungslink in der E-Mail an <strong>{identity.email}</strong>.
    </>}</p>
    <button type="button" className="feed-button feed-primary" disabled={action.busy || sending} onClick={verifyLink}>
      {action.busy ? 'Wird geprüft …' : 'Ich habe den Link geöffnet'}
    </button>
    <button type="button" className="feed-button" disabled={action.busy || sending || wait > 0} onClick={requestLink}>Link erneut senden</button>
    <FeedMessage error text={action.error || delivery.message || ''} />
  </div>;

  return <><form className="feed-form feed-code-form" onSubmit={event => {
    event.preventDefault();
    verifyCode(code);
  }}>
    <p id={instructionsId}>
      {formal ? 'Geben Sie den sechsstelligen Code für' : 'Gib den sechsstelligen Code für'} <strong>{identity.email}</strong> ein.
    </p>
    {delivery?.status === 'requested' && <p className="feed-muted" role="status">Code gesendet. Er ist 10 Minuten gültig.</p>}
    <label htmlFor={labelId}>Bestätigungscode</label>
    <div className="feed-code-field">
      <input id={labelId} aria-describedby={instructionsId} aria-invalid={!!action.error} className="feed-code-input"
        type="text" autoComplete="one-time-code" inputMode="numeric" name="verification-code"
        autoCapitalize="off" spellCheck={false} value={code} disabled={action.busy} autoFocus
        onChange={event => acceptCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
        onPaste={event => {
          event.preventDefault();
          paste(event.clipboardData.getData('text'));
        }} />
      {nativeFeedAccountAvailable && <button type="button" className="feed-button" disabled={action.busy || pasting}
        onClick={async () => {
          setPasting(true);
          try { paste(await pasteNativeCode()); }
          catch { action.setError('Halte das Codefeld gedrückt, um den Code einzufügen.'); }
          finally { setPasting(false); }
        }}>Code einfügen</button>}
    </div>
    <FeedMessage error text={action.error || delivery?.message || ''} />
    <button type="submit" className="feed-button feed-primary" disabled={action.busy || code.length !== 6}>
      {action.busy ? 'Code wird geprüft …' : 'Code bestätigen'}
    </button>
    <button type="button" className="feed-button" disabled={action.busy || sending || wait > 0} onClick={() => {
      action.setError('');
      void account.sendVerification(identity.uid);
    }}>
      {sending ? 'Code wird gesendet …' : wait ? `Neuer Code in ${wait} Sek.` : delivery ? 'Neuen Code senden' : 'Code anfordern'}
    </button>
  </form>
  <details className="feed-code-help">
    <summary>Keinen Code erhalten?</summary>
    <div className="feed-form">
      <p>Du kannst deine E-Mail-Adresse auch mit einem Bestätigungslink freischalten.</p>
      <div className="feed-actions">
        <button type="button" className="feed-button" disabled={action.busy || sending} onClick={requestLink}>Bestätigungslink anfordern</button>
      </div>
    </div>
  </details></>;
}
