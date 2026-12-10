import { useCallback, useEffect } from 'react';
import { CAMPUS_NAMES, type Campus, type FeedCourse } from '../../functions/src/model';
import { canonicalCourseName } from '../dhbwApi/courseName';
import { courseCatalog } from '../dhbwApi/studyOptions';
import type { ApiSelection } from '../store/preferences';
import { useResource } from './useResource';

export function usePrimaryFeedCourse(selection?: Pick<ApiSelection, 'site' | 'course' | 'degree'> | null, ready = true) {
  const site = selection?.site.toUpperCase();
  const courseName = selection?.course;
  const degree = selection?.degree;
  const campus = site && Object.prototype.hasOwnProperty.call(CAMPUS_NAMES, site) ? site as Campus : undefined;
  const load = useCallback(async (): Promise<FeedCourse | null> => {
    if (!campus || !courseName) return null;
    const name = canonicalCourseName(campus, courseName).toUpperCase();
    const row = (await courseCatalog(campus)).find(candidate =>
      canonicalCourseName(campus, candidate.name).toUpperCase() === name);
    return row ? { id: row.id, site: campus, key: campus + '-' + row.id,
      name: row.name, degree: row.degree?.name || degree || row.faculty || 'Weitere Kurse' } : null;
  }, [campus, courseName, degree]);
  const selected = ready && !!campus && !!courseName;
  const lookup = useResource(selected, load);
  useEffect(() => {
    if (!lookup.error) return;
    const retry = lookup.retry;
    window.addEventListener('online', retry, { once: true });
    return () => window.removeEventListener('online', retry);
  }, [lookup.error, lookup.retry]);
  return { course: !ready || selected ? lookup.value : null,
    courseReady: ready && (!selected || lookup.value !== undefined || !!lookup.error),
    courseError: lookup.error ? 'Der Kalenderkurs konnte gerade nicht geladen werden.' : '' };
}
