import { useCallback, useEffect, useState } from 'react';
import { PROFILE_NEW_MS, type Campus } from '../../functions/src/model';
import { feedCall } from './client';

export type CampusVisit = { checkedAt: number; noticeAt: number; dismissedAt: number; ownedCheckedAt?: number; campusOnly?: true };
const emptyVisit: CampusVisit = { checkedAt: 0, noticeAt: 0, dismissedAt: 0 };
const memory = new Map<string, CampusVisit>();

export function isNewCampusProfile(newAt: number | undefined, now: number) {
  return !!newAt && now - newAt < PROFILE_NEW_MS;
}

export function updateCampusVisit(visit: CampusVisit, updates: { checkedAt: number; latestAt: number; latestOwnedAt?: number }, now: number): CampusVisit {
  const { checkedAt, latestAt, latestOwnedAt } = updates;
  if (checkedAt < visit.checkedAt) return visit;
  const candidate = (at: number, visitedAt: number) => isNewCampusProfile(at, now) && at > visit.dismissedAt &&
    (at >= visitedAt || at === visit.noticeAt) ? at : 0;
  // Older visits did not include owned profiles. Give those profiles their own
  // cursor so a missed notice can still appear without reopening dismissed ones.
  return {
    ...visit, checkedAt, ...(latestOwnedAt !== undefined && { ownedCheckedAt: checkedAt }),
    noticeAt: Math.max(candidate(latestAt, visit.checkedAt), candidate(latestOwnedAt ?? 0, visit.ownedCheckedAt ?? 0)),
  };
}

function readVisit(key: string): CampusVisit {
  try {
    const stored = localStorage.getItem(key);
    if (stored) return { ...emptyVisit, ...JSON.parse(stored) };
  } catch { /* The notice still works in the current session. */ }
  return memory.get(key) ?? emptyVisit;
}

function writeVisit(key: string, visit: CampusVisit) {
  memory.set(key, visit);
  try { localStorage.setItem(key, JSON.stringify(visit)); } catch { /* Storage can be unavailable. */ }
}

export function useCampusProfileNotice(active: boolean, accountId: string | undefined, campus: Campus | undefined, now: number, revision = 0) {
  const key = accountId && campus ? 'campus-profile-visit:' + accountId + ':' + campus : '';
  const [record, setRecord] = useState<{ key: string; visit: CampusVisit }>();

  useEffect(() => {
    if (!key || !campus || !active) return;
    let current = true;
    let inFlight = false;
    let lastRequested = 0;
    setRecord({ key, visit: readVisit(key) });
    const check = () => {
      if (document.visibilityState !== 'visible' || inFlight || Date.now() - lastRequested < 30_000) return;
      inFlight = true;
      lastRequested = Date.now();
      void feedCall('profileUpdates', { campus }).then(updates => {
        if (!current) return;
        const visit: CampusVisit = { ...updateCampusVisit(readVisit(key), updates, Date.now()), campusOnly: true };
        writeVisit(key, visit);
        setRecord({ key, visit });
      }).catch(() => { /* Profile discovery is optional when offline. */ }).finally(() => { inFlight = false; });
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      current = false;
      document.removeEventListener('visibilitychange', check);
    };
  }, [active, campus, key, revision]);

  const dismiss = useCallback(() => {
    if (!key) return;
    const previous = readVisit(key);
    const visit = { ...previous, noticeAt: 0, dismissedAt: Math.max(previous.dismissedAt, previous.noticeAt) };
    writeVisit(key, visit);
    setRecord({ key, visit });
  }, [key]);

  return { visible: active && record?.key === key && record.visit.campusOnly === true && isNewCampusProfile(record.visit.noticeAt, now), dismiss };
}
