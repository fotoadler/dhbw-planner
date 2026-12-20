import { SecureStorage } from '@dhbw/capacitor-secure-storage';
import type { DualisDashboard } from '../dualis/types';
import { isSecureStorageAvailable } from './dualis';

const key = 'dualis.grades.v1';
let pending = Promise.resolve();

// Serialize changes so a slow write cannot put grades back after logout.
export function storeGrades(account?: string, dashboard?: DualisDashboard) {
  if (!isSecureStorageAvailable()) return Promise.resolve();
  pending = pending.then(async () => {
    if (!account || !dashboard) return SecureStorage.remove({ key });
    const modules = dashboard.modules.map(({ id, name, credits, grade, passed }) =>
      ({ id, name, credits, grade, passed }));
    const value = JSON.stringify({ account, savedAt: Date.now(), modules, summary: dashboard.summary });
    await SecureStorage.set({ key, value });
  }).catch(() => {});
  return pending;
}

export async function readGrades(account: string) {
  if (!isSecureStorageAvailable()) return null;
  try {
    await pending;
    const { value } = await SecureStorage.get({ key });
    if (!value) return null;
    const { account: owner, savedAt, modules, summary } = JSON.parse(value);
    if (owner !== account || !Number.isFinite(savedAt) || !Array.isArray(modules) ||
        !modules.every(m => m && [m.id, m.name, m.credits, m.grade].every(v => typeof v === 'string') &&
          typeof m.passed === 'boolean') ||
        (summary !== null && !['gpaTotal', 'gpaMainModules', 'creditsGained', 'creditsTotal']
          .every(k => summary[k] === null || Number.isFinite(summary[k])))) return null;
    const dashboard: DualisDashboard = { modules, summary, semesters: [] };
    return { dashboard, savedAt: savedAt as number };
  } catch {
    return null;
  }
}
