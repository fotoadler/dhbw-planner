const MARKS = {
  vegan: {
    label: 'Vegan',
    path: 'M8 13.5V7.8m0 1.4C4.8 9.2 2.5 7.3 2.5 4c3.4 0 5.5 1.9 5.5 5.2Zm0-.8c0-3.2 2.1-5.1 5.5-5.1 0 3.3-2.3 5.1-5.5 5.1Z',
  },
  vegetarian: {
    label: 'Vegetarisch',
    aliases: ['vegetarian'],
    path: 'M3 13.5 10 6M4.6 11.8C1.8 6.6 6 3.5 12.9 3.1c.3 6.5-3.3 10.1-8.3 8.7Z',
  },
  pork: {
    label: 'Schwein',
    aliases: ['schweinefleisch'],
    path: 'M4.1 5.4 2.3 3.6a.6.6 0 0 0-1 .4l.4 4.5c.2 3 2.7 5.1 6.3 5.1s6.1-2.1 6.3-5.1l.4-4.5a.6.6 0 0 0-1-.4l-1.8 1.8C10.8 4.7 9.4 4.4 8 4.4s-2.8.3-3.9 1ZM11 9.8c0 1-1.3 1.8-3 1.8s-3-.8-3-1.8S6.3 8 8 8s3 .8 3 1.8ZM7 9.8h.1m1.8 0H9',
  },
  beef: {
    label: 'Rind / Kalb',
    aliases: ['rind', 'rindfleisch', 'kalb', 'kalbfleisch'],
    path: 'M5.3 5.5C3 5.4 2.1 4.3 2 2.6 1.1 5.9 2 7.1 4.8 7.4m5.9-1.9c2.3-.1 3.2-1.2 3.3-2.9.9 3.3 0 4.5-2.8 4.8M5 6.5c0-1 1.2-1.5 3-1.5s3 .5 3 1.5l.5 4.8c.1 1.3-1.5 2.2-3.5 2.2s-3.6-.9-3.5-2.2L5 6.5Zm1.7 4.9h.1m2.4 0h.1',
  },
  poultry: {
    label: 'Geflügel',
    aliases: ['hähnchen', 'pute'],
    path: 'M5.1 8.3 3.8 9.6a1.4 1.4 0 1 0-1.5 2.2 1.4 1.4 0 1 0 2.2 1.5L6 11.8M5.1 8.3c-.1-2.2 2.1-5.7 4.7-6.1 2.4-.4 4.4 1.6 4 4-.5 2.8-3.8 5.9-6.3 5.6-1.5-.2-2.3-1.7-2.4-3.5Z',
  },
  lamb: {
    label: 'Lamm',
    aliases: ['lammfleisch', 'schaf'],
    path: 'M5.8 4.9a2.1 2.1 0 0 1 4.4 0c2-1.6 4.3-.4 4.3 1.4S13.1 9 11.7 8.5c.1 2.7-1.3 5-3.7 5s-3.8-2.3-3.7-5C2.9 9 1.5 8.1 1.5 6.3s2.3-3 4.3-1.4Zm.1 3.5H6m4 0h.1M7 11l1 .8 1-.8',
  },
  game: {
    label: 'Wild',
    aliases: ['wildfleisch'],
    path: 'M5.8 7.5C3.5 7 2 5 2 2.5M3.3 5.6c1-.4 1.3-1.3 1.3-2.3M10.2 7.5C12.5 7 14 5 14 2.5m-1.3 3.1c-1-.4-1.3-1.3-1.3-2.3M5.8 7.5 4 8v.8c.3 1 .9 1.2 1.8 1.2L7 13.5h2l1.2-3.5c.9 0 1.5-.2 1.8-1.2V8l-1.8-.5H5.8Z',
  },
  fish: {
    label: 'Fisch / Meeresfrüchte',
    aliases: ['fisch', 'meeresfrüchte'],
    path: 'M11 8c-1.2 1.8-2.8 3.2-5 3.2-1.8 0-3.4-1.2-4.5-3.2C2.6 6 4.2 4.8 6 4.8c2.2 0 3.8 1.4 5 3.2l3.5-2.7v5.4L11 8ZM5.2 8h.1',
  },
  meat: {
    label: 'Fleisch',
    aliases: ['fleischhaltig'],
    path: 'M3.3 6.7c1.8-2.1 3.6-4.2 7-4.2 2.4 0 4.1 1.8 4.1 4s-1.9 3.2-3.8 4.8c-1.4 1.2-2.2 2.2-4.7 2.2-2.4 0-4-1.5-4-3.4 0-1.5.6-2.4 1.4-3.4Zm5.5-.2a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0Z',
  },
  animal: {
    label: 'Tierisch',
    path: 'M3 2.5V6a2 2 0 0 0 4 0V2.5M5 2.5v11m7 0v-11c-1.4 1-2 2.6-2 4.2V9h2',
  },
  welfare: {
    label: 'Bessere Tierhaltung',
    path: 'M8 13S2 9.5 2 5.9a3 3 0 0 1 6-1.1 3 3 0 0 1 6 1.1C14 9.5 8 13 8 13Zm-2-5h4M8 6v4',
  },
  regional: {
    label: 'Regional',
    path: 'M12.5 6.5c0 3-4.5 7-4.5 7s-4.5-4-4.5-7a4.5 4.5 0 0 1 9 0ZM9.5 6.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z',
  },
  mixed: {
    label: 'Mehrdeutige Angaben',
    path: 'M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0ZM6.4 6.2a1.6 1.6 0 0 1 3.2 0c0 1.1-1.6 1.5-1.6 2.7m0 2h.1',
  },
  other: {
    label: 'Weitere Kennzeichnung',
    path: 'M2 2.5h5l6.8 6.8-4.5 4.5L2 6.8V2.5Zm2.5 2.2h.1',
  },
};

type DietMark = keyof typeof MARKS;
const MARK_ORDER = Object.keys(MARKS) as DietMark[];
const ANIMAL_MARKS: DietMark[] = ['pork', 'beef', 'poultry', 'lamb', 'game', 'fish', 'meat', 'animal'];

function isPlant(mark: DietMark): boolean {
  return mark === 'vegan' || mark === 'vegetarian';
}

function normalize(label: string): string {
  return label.trim().toLowerCase().replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ');
}

const MARK_BY_LABEL = new Map<string, DietMark>();
for (const mark of MARK_ORDER) {
  if (mark === 'other' || mark === 'mixed') continue;
  const definition = MARKS[mark];
  MARK_BY_LABEL.set(normalize(definition.label), mark);
  if ('aliases' in definition) {
    for (const alias of definition.aliases) MARK_BY_LABEL.set(alias, mark);
  }
}

export function getDietMarks(labels: string[]) {
  const marks = new Set<DietMark>();
  const notes = new Map<string, string>();
  for (const value of labels) {
    const label = normalize(value);
    if (!label) continue;
    const mark = MARK_BY_LABEL.get(label);
    marks.add(mark ?? 'other');
    if (!mark) notes.set(label, value.trim());
  }

  // Operators can publish multiple options in one row. Avoid labelling the
  // whole dish as plant-based when it also has an animal-source label.
  if ([...marks].some(isPlant) && ANIMAL_MARKS.some((mark) => marks.has(mark))) {
    marks.delete('vegan');
    marks.delete('vegetarian');
    marks.add('mixed');
    for (const value of labels) {
      const label = normalize(value);
      if (label) notes.set(label, value.trim());
    }
  }

  return { marks: MARK_ORDER.filter((mark) => marks.has(mark)), notes: [...notes.values()] };
}

export function DietLegend({ marks }: { marks: Set<DietMark> }) {
  if (!marks.size) return null;
  return (
    <ul className="mensa__dietlegend" aria-label="Legende der Speiseplan-Symbole">
      {MARK_ORDER.filter((mark) => marks.has(mark)).map((mark) => (
        <li key={mark}><DietIcon mark={mark} decorative />{MARKS[mark].label}</li>
      ))}
    </ul>
  );
}

export function DietIcon({ mark, decorative = false }: { mark: DietMark; decorative?: boolean }) {
  const { label, path } = MARKS[mark];
  return (
    <svg
      className={isPlant(mark) ? 'mensa__dieticon mensa__dieticon--plant' : 'mensa__dieticon'}
      viewBox="0 0 16 16"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
    >
      <path d={path} />
    </svg>
  );
}
