import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { closeEmbeddedMail, isEmbeddedMailAvailable, moveEmbeddedMail, openEmbeddedMail } from '../mail/embedded';
import { mailNavigationHosts, mailProviderForSite } from '../mail/providers';
import { siteConfigurationFor } from '../dhbw/siteConfiguration';
import { FEEDBACK_EMAIL } from '../lib/projectLinks';

interface Props {
  site: string;
  nativeNavigation?: boolean;
  dark?: boolean;
  active: boolean;
  prepare: boolean;
}

export function MailView({ site, nativeNavigation = false, dark = false, active, prepare }: Props) {
  const siteConfig = siteConfigurationFor(site);
  const provider = mailProviderForSite(site);
  const feedbackHref = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(
    'DHBW Planner – Mailzugang',
  )}&body=${encodeURIComponent(
    `Standort: ${siteConfig.label}${siteConfig.site ? ` (${siteConfig.site})` : ''}\n\nMailprovider oder Anmeldeseite:\n`,
  )}`;
  const helpHref = siteConfig.mailSupport?.href ?? feedbackHref;
  const helpLabel = siteConfig.mailSupport?.label ?? 'Informationen senden';
  const nativeMailView = isEmbeddedMailAvailable();
  const [requested, setRequested] = useState(prepare);
  const [nativeOpenFailed, setNativeOpenFailed] = useState(false);
  const webmailUrls = useMemo(
    () => (provider ? [provider.webmailUrl, ...(provider.fallbackUrls ?? [])] : []),
    [provider?.fallbackUrls, provider?.webmailUrl],
  );

  useEffect(() => { if (prepare) setRequested(true); }, [prepare]);
  useLayoutEffect(() => {
    if (provider && nativeMailView) moveEmbeddedMail(active ? 0 : 1, active);
  }, [active, nativeMailView, provider]);

  useEffect(() => {
    if (!requested || !provider || !nativeMailView) return;

    setNativeOpenFailed(false);
    const navigationHosts = mailNavigationHosts(provider);
    let cancelled = false;

    const openFirstAvailable = async (index: number): Promise<void> => {
      if (cancelled || index >= webmailUrls.length) {
        if (!cancelled) setNativeOpenFailed(true);
        return;
      }
      try {
        await openEmbeddedMail(webmailUrls[index], navigationHosts, nativeNavigation, dark);
      } catch {
        await openFirstAvailable(index + 1);
      }
    };

    void openFirstAvailable(0);

    return () => {
      cancelled = true;
      void closeEmbeddedMail();
    };
  }, [requested, nativeMailView, nativeNavigation, dark, provider, webmailUrls]);

  if (!provider) {
    return (
      <main className="mailview mailview--help dayview">
        <section className="mailview__help" aria-labelledby="mail-help-title">
          <p className="mailview__site">{siteConfig.label}</p>
          <h2 id="mail-help-title">{siteConfig.mailUnavailableTitle ?? 'Noch kein Mailzugang hinterlegt'}</h2>
          <p className="mailview__helptext">
            {siteConfig.mailUnavailableReason ??
              'Für diesen Standort ist noch keine verlässliche Anmeldeseite hinterlegt.'}
          </p>
          {siteConfig.mailUnavailableInstructions && (
            <p className="mailview__helptext mailview__helptext--secondary">
              {siteConfig.mailUnavailableInstructions}
            </p>
          )}
          <a className="setup__button mailview__helpaction" href={helpHref}>
            {helpLabel}
          </a>
          {siteConfig.mailContribution && (
            <a
              className="mailview__contribution"
              href={siteConfig.mailContribution.href}
              target="_blank"
              rel="noreferrer"
            >
              {siteConfig.mailContribution.label} <span aria-hidden="true">↗</span>
            </a>
          )}
        </section>
      </main>
    );
  }

  if (nativeMailView && !nativeOpenFailed) {
    return (
      <main className="mailview mailview--launch dayview">
        {/* Die native Mail-WebView blendet sich erst ein, wenn sie etwas
            gezeichnet hat. Bis dahin ist dieser Ladehinweis sichtbar. */}
        <div className="mailview__loading" aria-live="polite">
          <span className="setup__spinner" aria-hidden="true" />
          <span>Mail wird geöffnet …</span>
        </div>
      </main>
    );
  }

  return (
    <main className="mailview mailview--fallback dayview">
      <p className="mailview__fallbacktext">Uni-Mail</p>
      <a className="setup__button mailview__open" href={provider.webmailUrl} target="_blank" rel="noreferrer">
        Mail öffnen <span aria-hidden="true">↗</span>
      </a>
      {provider.fallbackUrls?.map((url) => (
        <a key={url} className="mailview__fallbacklink" href={url} target="_blank" rel="noreferrer">
          Alternativen Mailzugang öffnen <span aria-hidden="true">↗</span>
        </a>
      ))}
      {nativeOpenFailed && (
        <p className="setup__error" role="alert">
          Die eingebettete Mail-Ansicht konnte nicht geöffnet werden. Bitte öffne die Mail einmal manuell.
        </p>
      )}
    </main>
  );
}
