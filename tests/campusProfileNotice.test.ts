import { describe, expect, it } from 'vitest';
import { PROFILE_NEW_MS } from '../src/feed/shared/model';
import { isNewCampusProfile, updateCampusVisit } from '../src/feed/useCampusProfileNotice';

const now = 1_800_000_000_000;
const visit = { checkedAt: now - 5000, noticeAt: 0, dismissedAt: 0 };

describe('campus profile notices', () => {
  it('notifies about newer profiles while retaining an undismissed notice between visits', () => {
    const latestAt = now - 4000;
    const updated = updateCampusVisit(visit, { checkedAt: now, latestAt }, now);
    expect(updated.noticeAt).toBe(latestAt);
    expect(updateCampusVisit(updated, { checkedAt: now + 1000, latestAt }, now + 1000).noticeAt).toBe(latestAt);
    expect(updateCampusVisit(visit, { checkedAt: now, latestAt: now - 6000 }, now).noticeAt).toBe(0);
  });

  it('keeps a dismissed notice closed until another relevant arrival', () => {
    const saved = { checkedAt: now, noticeAt: 0, dismissedAt: now };
    expect(updateCampusVisit(saved, { checkedAt: now + 1000, latestAt: now }, now + 1000).noticeAt).toBe(0);
    expect(updateCampusVisit(saved, { checkedAt: now + 1000, latestAt: now + 10 }, now + 1000).noticeAt).toBe(now + 10);
  });

  it('shows an owned profile missed by older visits without restoring dismissed notices', () => {
    const owned = now - 8000;
    const first = updateCampusVisit(visit, { checkedAt: now, latestAt: 0, latestOwnedAt: owned }, now);
    expect(first.noticeAt).toBe(owned);
    expect(updateCampusVisit(first, { checkedAt: now + 1000, latestAt: 0, latestOwnedAt: owned }, now + 1000).noticeAt).toBe(owned);
    const dismissed = { ...first, noticeAt: 0, dismissedAt: owned };
    expect(updateCampusVisit(dismissed, { checkedAt: now + 1000, latestAt: 0, latestOwnedAt: owned }, now + 1000).noticeAt).toBe(0);
    expect(updateCampusVisit(dismissed, { checkedAt: now + 1000, latestAt: 0, latestOwnedAt: now + 1 }, now + 1000).noticeAt).toBe(now + 1);
  });

  it('expires the badge and notice after seven days', () => {
    const latestAt = now - PROFILE_NEW_MS;
    expect(isNewCampusProfile(latestAt + 1, now)).toBe(true);
    expect(isNewCampusProfile(latestAt, now)).toBe(false);
    expect(updateCampusVisit({ ...visit, noticeAt: latestAt }, { checkedAt: now, latestAt }, now).noticeAt).toBe(0);
  });

  it('leaves a newer snapshot intact if an older cached response arrives', () => {
    const saved = { checkedAt: now, noticeAt: now - 500, dismissedAt: 0 };
    expect(updateCampusVisit(saved, { checkedAt: now - 100, latestAt: 0 }, now)).toBe(saved);
  });
});
