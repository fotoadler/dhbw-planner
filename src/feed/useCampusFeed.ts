import { useCallback, useEffect, useRef, useState } from 'react';
import type { CalendarRegistration, Viewer } from '../../functions/src/model';
import { feedCall, feedError } from './client';

type Identity = { uid: string; anonymous: boolean; email: string | null; displayName?: string | null; verified: boolean };
type VerificationDelivery = {
  uid: string; status: 'sending' | 'requested' | 'error'; channel?: 'code' | 'link'; message?: string; resendAfter?: number;
};

function resumeVerificationLink(uid: string): VerificationDelivery | undefined {
  try {
    const sentAt = Number(sessionStorage.getItem('campus-verification-link:' + uid));
    if (sentAt > 0 && Date.now() - sentAt < 60 * 60_000) {
      return { uid, status: 'requested', channel: 'link', resendAfter: sentAt + 60_000 };
    }
  } catch { /* Verification also works without session storage. */ }
}

function readCached(uid: string): CalendarRegistration[] {
  try {
    const json = localStorage.getItem('campus-feed-registrations:' + uid);
    return json ? JSON.parse(json) as CalendarRegistration[] : [];
  } catch {
    return [];
  }
}

export function useCampusFeed(enabled: boolean, includeCalendar = true, feedActive = true) {
  const [identity, setIdentity] = useState<Identity | null>(null);
  const current = useRef<string | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [registrations, setRegistrations] = useState<CalendarRegistration[]>([]);
  const [error, setError] = useState('');
  const [initialized, setInitialized] = useState(false);
  const [verificationDelivery, setVerificationDelivery] = useState<VerificationDelivery>();
  const [verifiedNow, setVerifiedNow] = useState<string>();
  const sendingVerification = useRef(new Set<string>());
  const waitingForLink = useRef(false);
  waitingForLink.current = verificationDelivery?.status === 'requested' && verificationDelivery.channel === 'link';
  const sequence = useRef(0);
  const lastSync = useRef(0);
  const lastCalendarSync = useRef(0);
  const activeFeed = useRef(feedActive);
  activeFeed.current = feedActive;
  const accountType = useRef<{ anonymous: boolean; verified: boolean }>();

  const refreshCalendar = useCallback(async (uid: string) => {
    if (!enabled || !includeCalendar) return;
    lastCalendarSync.current = Date.now();
    try {
      const calendar = await feedCall('registrations');
      if (uid !== current.current) return;
      setRegistrations(calendar);
      localStorage.setItem('campus-feed-registrations:' + uid, JSON.stringify(calendar));
    } catch { /* Keep the cached calendar while unavailable. */ }
  }, [enabled, includeCalendar]);

  const refresh = useCallback(async (prompt = false) => {
    if (!enabled || !activeFeed.current) return;
    try {
      if (prompt) await (await import('./firebase')).ensureFeedUser();
      const idAtStart = current.current;
      const request = ++sequence.current;
      lastSync.current = Date.now();
      try {
        const state = await feedCall('viewer');
        if (request !== sequence.current || (idAtStart && idAtStart !== state.uid)) return;
        setViewer(state);
        setError('');
      } catch (cause) {
        if (request === sequence.current) setError(feedError(cause));
      }
    } catch (cause) { setError(feedError(cause)); }
  }, [enabled]);

  const sendVerification = async (uid: string, useLink = false) => {
    if (sendingVerification.current.has(uid)) return;
    sendingVerification.current.add(uid);
    setVerificationDelivery(previous => ({ uid, status: 'sending',
      channel: useLink ? 'link' : previous?.uid === uid ? previous.channel : undefined }));
    try {
      const firebase = await import('./firebase');
      const result = await firebase.requestVerification(uid, useLink);
      if (result.kind === 'link') {
        try { sessionStorage.setItem('campus-verification-link:' + uid, String(Date.now())); } catch { /* Optional. */ }
      }
      setVerificationDelivery(previous => previous?.uid !== uid ? previous
        : result.kind === 'verified' ? undefined : { uid, status: 'requested', channel: result.kind, resendAfter: result.resendAfter });
      if (result.kind === 'verified') {
        await firebase.refreshIdentity();
        await refresh();
      }
    } catch (cause) {
      const code = typeof cause === 'object' && cause && 'code' in cause ? cause.code : '';
      const message = code === 'auth/too-many-requests' || code === 'auth/quota-exceeded'
        ? 'Die Bestätigungs-E-Mail kann gerade nicht erneut angefordert werden. Versuche es später noch einmal.'
        : code === 'auth/network-request-failed' ? 'Keine Verbindung. Versuche erneut, die Bestätigungs-E-Mail anzufordern.'
          : code === 'functions/resource-exhausted' ? feedError(cause)
          : 'Die Bestätigungs-E-Mail konnte nicht angefordert werden. Versuche es erneut.';
      setVerificationDelivery(previous => previous?.uid === uid ? { ...previous, status: 'error', message } : previous);
    } finally { sendingVerification.current.delete(uid); }
  };

  const confirmVerification = async (uid: string, code: string) => {
    await (await import('./firebase')).confirmVerificationCode(uid, code);
    if (current.current === uid) setVerifiedNow(uid);
    await refresh();
  };

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let unsubscribe = () => {};
    void import('./firebase').then(({ observeFeedAuth }) => {
      if (!active) return;
      unsubscribe = observeFeedAuth(user => {
        const uid = user?.uid ?? null;
        if (uid && uid === current.current && !accountType.current?.anonymous &&
            accountType.current?.verified === false && user?.emailVerified) {
          setVerifiedNow(uid);
          try { sessionStorage.removeItem('campus-verification-link:' + uid); } catch { /* Optional. */ }
        }
        if (current.current !== uid) {
          sequence.current++;
          lastSync.current = 0;
          lastCalendarSync.current = 0;
          current.current = uid;
          setViewer(null);
          setVerifiedNow(undefined);
          setVerificationDelivery(previous => previous?.uid === uid ? previous : uid ? resumeVerificationLink(uid) : undefined);
          if (includeCalendar) setRegistrations(uid ? readCached(uid) : []);
        }
        const verificationChanged = accountType.current?.verified !== user?.emailVerified;
        accountType.current = user ? { anonymous: user.isAnonymous, verified: user.emailVerified } : undefined;
        setIdentity(user ? { uid: user.uid, anonymous: user.isAnonymous, email: user.email, displayName: user.displayName, verified: user.emailVerified } : null);
        setInitialized(true);
        if (uid && !lastCalendarSync.current) void refreshCalendar(uid);
        if (user && (verificationChanged || Date.now() - lastSync.current >= 180_000)) void refresh();
      });
    }).catch(cause => { if (active) { setInitialized(true); setError(feedError(cause)); } });
    const resume = () => {
      if (document.visibilityState !== 'visible' || !current.current) return;
      if (Date.now() - lastCalendarSync.current >= 180_000) void refreshCalendar(current.current);
      if (!activeFeed.current) return;
      const type = accountType.current;
      const unverifiedAccount = type && !type.anonymous && !type.verified;
      if (!(unverifiedAccount && waitingForLink.current) && Date.now() - lastSync.current < (unverifiedAccount ? 10_000 : 180_000)) return;
      if (!unverifiedAccount) { void refresh(); return; }
      const previous = lastSync.current;
      void import('./firebase').then(({ refreshIdentity }) => refreshIdentity()).catch(() => {}).finally(() => {
        if (lastSync.current === previous) void refresh();
      });
    };
    document.addEventListener('visibilitychange', resume);
    return () => { active = false; unsubscribe(); document.removeEventListener('visibilitychange', resume); };
  }, [enabled, includeCalendar, refresh, refreshCalendar]);

  useEffect(() => {
    if (feedActive && identity && Date.now() - lastSync.current >= 180_000) void refresh();
  }, [feedActive, identity, refresh]);

  const changeFollow = useCallback(async (id: string, active: boolean) => {
    const uid = current.current;
    const follows = await feedCall('follow', { id, active });
    if (uid === current.current) setViewer(previous => previous ? { ...previous, follows, push: previous.push
      ? { ...previous.push, mutedProfiles: previous.push.mutedProfiles.filter(profileId => follows.includes(profileId)) }
      : undefined } : previous);
  }, []);
  const changePush = useCallback(async (enabled: boolean, profileId?: string, enableFeed = false, courseKey?: string) => {
    const uid = current.current;
    const push = profileId
      ? await feedCall('setProfilePush', { id: profileId, active: enabled, enableFeed, courseKey })
      : await feedCall('setPush', { enabled });
    if (uid === current.current) setViewer(previous => previous ? { ...previous, push } : previous);
  }, []);
  const changeCoursePush = useCallback(async (courseKey: string, active: boolean, enableFeed = false) => {
    const uid = current.current;
    const push = await feedCall('setCoursePush', { courseKey, active, enableFeed });
    if (uid === current.current) setViewer(previous => previous ? { ...previous, push } : previous);
  }, []);
  const recordRegistration = useCallback((appointment: CalendarRegistration) => {
    setRegistrations(previous => [...previous.filter(item => item.id !== appointment.id), appointment]);
  }, []);
  return { identity, viewer, registrations, error, initialized, refresh, changeFollow, changePush, changeCoursePush, recordRegistration,
    sendVerification, confirmVerification, verificationCompleted: !!identity && verifiedNow === identity.uid,
    verificationDelivery: verificationDelivery?.uid === identity?.uid ? verificationDelivery : undefined };
}

export type CampusFeedAccount = ReturnType<typeof useCampusFeed>;
