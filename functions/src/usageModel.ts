import type { Campus } from './model.js';

export const USAGE_WINDOW_DAYS = 200;
export const USAGE_MIN_COUNT = 5;
export const USAGE_REPORT_GAP_DAYS = 3;
export const USAGE_DAY_MS = 86_400_000;
export const USAGE_LABEL_PATTERN = /^[\p{L}\p{M}\p{N} .()&+,/'’_–-]{1,140}$/u;

export type UsageSelection = { campus: Campus; degree: string; course: string };
export type UsageCounts = {
  measuredAt: number;
  windowDays: number;
  hasReports: boolean;
  active: number | null;
  withoutCampus: number | null;
  campuses: { campus: Campus; active: number | null }[];
  degrees: { campus: Campus | null; degree: string; active: number }[];
  courses: (UsageSelection & { active: number })[];
  channels: { id: string; name: string; handle?: string; active: number | null }[];
};
