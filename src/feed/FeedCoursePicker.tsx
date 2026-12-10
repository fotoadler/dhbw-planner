import { useState } from 'react';
import { CAMPUS_NAMES, type Campus, type CourseChoice, type FeedCourse } from '../../functions/src/model';
import { feedCall } from './client';
import { FeedIcon } from './FeedCards';
import './courseRequests.css';

type Catalog = { courses?: FeedCourse[]; error?: boolean };

export function FeedCoursePicker({ initial, value, onChange }: {
  initial?: Campus; value: CourseChoice[]; onChange: (courses: CourseChoice[]) => void;
}) {
  const [catalogs, setCatalogs] = useState<Partial<Record<Campus, Catalog>>>({});

  async function load(site: Campus) {
    setCatalogs(current => ({ ...current, [site]: {} }));
    try {
      const courses = await feedCall('courseCatalog', { campus: site });
      setCatalogs(current => ({ ...current, [site]: { courses } }));
    } catch {
      setCatalogs(current => ({ ...current, [site]: { error: true } }));
    }
  }

  const names = new Map(Object.values(catalogs).flatMap(entry => entry.courses ?? []).map(row => [row.key, row.name]));
  const camps = Object.keys(CAMPUS_NAMES) as Campus[];
  if (initial && camps.includes(initial)) camps.splice(0, 0, ...camps.splice(camps.indexOf(initial), 1));

  return <div className="feed-form-section">
    <strong>Standorte und Kurse</strong>
    <div className="feed-course-tree">
      {camps.map(site => {
        const catalog = catalogs[site];
        const picked = new Set(value.filter(item => item.site === site).map(item => item.id));
        const degrees = new Map<string, FeedCourse[]>();
        for (const course of catalog?.courses ?? []) {
          const courses = degrees.get(course.degree) ?? [];
          courses.push(course);
          degrees.set(course.degree, courses);
        }
        return <details key={site} className="feed-course-campus" onToggle={event => {
          if (event.currentTarget.open && !catalog) void load(site);
        }}>
          <summary><FeedIcon kind="pin" /><span>{CAMPUS_NAMES[site]}</span>
            <CourseSelectionCount count={picked.size} /><FeedIcon kind="back" /></summary>
          <div className="feed-course-degrees">
            {!catalog?.courses && !catalog?.error && <p role="status">Studiengänge werden geladen …</p>}
            {catalog?.error && <><p className="feed-error" role="alert">Die DHBW-Kurse konnten nicht geladen werden.</p>
              <button type="button" className="feed-button" onClick={() => void load(site)}>Erneut versuchen</button></>}
            {catalog?.courses?.length === 0 && <p>Für diesen Standort sind keine Kurse verfügbar.</p>}
            {[...degrees].sort(([a], [b]) => a.localeCompare(b, 'de')).map(([degree, courses]) => <details key={degree} className="feed-course-degree">
              <summary><span>{degree}</span><CourseSelectionCount count={courses.filter(course => picked.has(course.id)).length} />
                <FeedIcon kind="back" /></summary>
              <div className="feed-course-leaves">
                {courses.sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true })).map(course =>
                  <label key={course.id}><input type="checkbox" checked={picked.has(course.id)} onChange={event =>
                    onChange(event.target.checked ? [...value, { site, id: course.id }]
                      : value.filter(item => item.site !== site || item.id !== course.id))} />{course.name}</label>)}
              </div>
            </details>)}
          </div>
        </details>;
      })}
    </div>
    {!!value.length && <div className="feed-course-selection">
      <strong>{value.length} {value.length === 1 ? 'Kurs ausgewählt' : 'Kurse ausgewählt'}</strong>
      <div className="feed-actions">{value.map(course => {
        const key = course.site + '-' + course.id;
        const name = names.get(key) ?? key;
        return <button key={key} type="button" className="feed-button" aria-label={name + ' aus der Auswahl entfernen'}
          onClick={() => onChange(value.filter(item => item.site !== course.site || item.id !== course.id))}>
          {name}<FeedIcon kind="close" />
        </button>;
      })}</div>
    </div>}
  </div>;
}

function CourseSelectionCount({ count }: { count: number }) {
  return count ? <small className="feed-course-count" aria-label={count + ' ausgewählt'}>{count}</small> : null;
}
