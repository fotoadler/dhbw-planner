import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { CAMPUS_NAMES, type Campus } from '../../functions/src/model';
import { USAGE_DAY_MS, USAGE_LABEL_PATTERN, USAGE_REPORT_GAP_DAYS, type UsageSelection } from '../../functions/src/usageModel';
import type { ApiSelection } from '../store/preferences';
import { feedCall } from './client';
import { feedEmulatorHost } from './config';

const storageKey = 'campus-usage-v1';
export const usageAvailable = Capacitor.isNativePlatform() || !!feedEmulatorHost;

type Checkpoint = { day: number; signature: string };
type ReportingState = {
  choiceKey: string;
  subscriptionKey: string;
  choice?: Checkpoint;
  subscriptions?: Checkpoint;
};

function usageSelection(selection?: ApiSelection | null): UsageSelection | null {
  if (!selection || !Object.prototype.hasOwnProperty.call(CAMPUS_NAMES, selection.site)
    || !USAGE_LABEL_PATTERN.test(selection.degree) || !USAGE_LABEL_PATTERN.test(selection.course)) return null;
  return { campus: selection.site as Campus, degree: selection.degree, course: selection.course };
}

function due(checkpoint: Checkpoint | undefined, day: number, signature: string) {
  return !checkpoint || checkpoint.signature !== signature || day - checkpoint.day >= USAGE_REPORT_GAP_DAYS;
}

export function useUsageReporting(ready: boolean, selection: ApiSelection | null | undefined,
  accountId?: string, follows?: string[]) {
  const choice = usageSelection(selection);
  const choiceSignature = JSON.stringify(choice);
  const subscriptionSignature = follows ? JSON.stringify([...follows].sort()) : undefined;
  const current = useRef({ choice, accountId });
  current.current = { choice, accountId };
  const lastAccount = useRef<string>();
  const queue = useRef(Promise.resolve());

  useEffect(() => {
    if (!ready || !usageAvailable) return;
    let currentEffect = true;
    const run = () => {
      queue.current = queue.current.catch(() => {}).then(async () => {
        if (!currentEffect || document.visibilityState !== 'visible') return;
        const requested = current.current;
        const { value } = await Preferences.get({ key: storageKey });
        if (!currentEffect) return;
        let saved: ReportingState | undefined;
        try { saved = value ? JSON.parse(value) : undefined; } catch { /* Start with fresh reporting keys. */ }
        if (!saved) {
          saved = { choiceKey: crypto.randomUUID(), subscriptionKey: crypto.randomUUID() };
          await Preferences.set({ key: storageKey, value: JSON.stringify(saved) });
        }
        if (!currentEffect) return;
        const day = Math.floor(Date.now() / USAGE_DAY_MS);
        const followsSignature = subscriptionSignature ?? saved.subscriptions?.signature ?? '';
        const changedAccount = !!lastAccount.current && lastAccount.current !== requested.accountId;
        const needsReport = changedAccount || due(saved.choice, day, choiceSignature) || due(saved.subscriptions, day, followsSignature);
        if (!needsReport) {
          if (requested.accountId) lastAccount.current = requested.accountId;
          return;
        }
        await feedCall('recordUsage', {
          choice: { key: saved.choiceKey, selection: requested.choice },
          subscriptionKey: saved.subscriptionKey,
        });
        saved.choice = { day, signature: choiceSignature };
        saved.subscriptions = { day, signature: followsSignature };
        lastAccount.current = current.current.accountId ?? requested.accountId;
        await Preferences.set({ key: storageKey, value: JSON.stringify(saved) });
      }).catch(() => { /* Retry on the next foreground session or connection. */ });
    };
    run();
    window.addEventListener('online', run);
    document.addEventListener('visibilitychange', run);
    return () => {
      currentEffect = false;
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', run);
    };
  }, [accountId, choiceSignature, ready, subscriptionSignature]);
}
