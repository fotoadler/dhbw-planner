import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { SecureStorage } from '@dhbw/capacitor-secure-storage';

const KEY = 'dualis.deviceProtection.v1';
const TAB_GRACE_MS = 60_000;

export function useDualisProtection(active: boolean) {
  const available = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SecureStorage');
  const [enabled, setEnabled] = useState<boolean | null>(available ? null : false);
  const [unlocked, setUnlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retryRequired, setRetryRequired] = useState(false);
  const [foreground, setForeground] = useState(true);
  const [message, setMessage] = useState('');
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerEligible, setOfferEligible] = useState(false);
  const [signedInManually, setSignedInManually] = useState(false);
  const offerAfterLogin = useCallback(() => setSignedInManually(true), []);
  const pending = useRef(false);
  const tabVisit = useRef(0);
  const backgroundChanges = useRef(0);
  const graceDeadline = useRef<number>();

  useEffect(() => {
    if (!available) return;
    let current = true;
    void Preferences.get({ key: KEY }).then(({ value }) => {
      if (!current) return;
      setEnabled(value === 'true');
      setOfferEligible(value === null);
    }).catch(() => {
      if (current) setMessage('Der Dualis-Schutz konnte nicht geladen werden.');
    });
    // Face ID temporarily makes the app inactive without leaving it.
    const registrations = [
      NativeApp.addListener('pause', () => {
        backgroundChanges.current += 1;
        graceDeadline.current = undefined;
        setForeground(false);
        setUnlocked(false);
      }),
      NativeApp.addListener('resume', () => setForeground(true)),
    ];
    return () => {
      current = false;
      for (const registration of registrations) void registration.then(listener => listener.remove()).catch(() => {});
    };
  }, [available]);

  useLayoutEffect(() => {
    if (!active) {
      tabVisit.current += 1;
      setRetryRequired(false);
    }
  }, [active]);

  useLayoutEffect(() => {
    if (active) {
      if (graceDeadline.current !== undefined && graceDeadline.current <= Date.now()) setUnlocked(false);
      graceDeadline.current = undefined;
      return;
    }
    if (!unlocked) return;
    const deadline = graceDeadline.current ?? Date.now() + TAB_GRACE_MS;
    graceDeadline.current = deadline;
    const timer = setTimeout(() => setUnlocked(false), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [active, unlocked]);

  useEffect(() => {
    if (active && offerEligible && signedInManually) setOfferOpen(true);
  }, [active, offerEligible, signedInManually]);

  const updateProtection = useCallback(async (next: boolean) => {
    await Preferences.set({ key: KEY, value: String(next) });
    setEnabled(next);
    setOfferEligible(false);
    setOfferOpen(false);
  }, []);

  const dismissOffer = async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      await updateProtection(false);
      setMessage('');
    } catch {
      setMessage('Die Einstellung konnte nicht gespeichert werden.');
    } finally {
      pending.current = false;
    }
  };

  const authenticate = useCallback(async (next?: boolean) => {
    if (!available || pending.current || enabled === null) return;
    const visit = tabVisit.current;
    pending.current = true;
    setBusy(true);
    setMessage('');
    try {
      const purpose = next === undefined ? 'unlock' : next ? 'enable' : 'disable';
      const { authenticated } = await SecureStorage.authenticateDevice({ purpose });
      if (!authenticated) {
        if (next === undefined && active && tabVisit.current === visit) setRetryRequired(true);
        return;
      }
      const backgroundAtApproval = backgroundChanges.current;
      if (next !== undefined) await updateProtection(next);
      setUnlocked(next !== false && active && tabVisit.current === visit
        && backgroundChanges.current === backgroundAtApproval);
      setRetryRequired(false);
    } catch (error) {
      if (next === undefined && active && tabVisit.current === visit) setRetryRequired(true);
      const unavailable = (error as { code?: string })?.code === 'DEVICE_LOCK_UNAVAILABLE';
      setMessage(unavailable ? 'Richte zuerst eine Gerätesperre mit PIN, Passwort oder Muster ein.'
        : 'Die Gerätebestätigung konnte nicht abgeschlossen werden.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [active, available, enabled, updateProtection]);

  useEffect(() => {
    if (active && enabled === true && foreground && !unlocked && !retryRequired && !busy) void authenticate();
  }, [active, authenticate, busy, enabled, foreground, retryRequired, unlocked]);

  const graceExpired = graceDeadline.current !== undefined && graceDeadline.current <= Date.now();
  return { available, enabled, locked: enabled !== false && (!active || !unlocked || graceExpired),
    busy, retryRequired, message, authenticate, offerAfterLogin, offerOpen: offerOpen && active, dismissOffer };
}
