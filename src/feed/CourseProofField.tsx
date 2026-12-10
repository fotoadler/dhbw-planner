import { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { COURSE_PROOF_MAX_BYTES, type CourseProof } from '../../functions/src/model';
import { FeedIcon } from './FeedCards';

export function CourseProofField({ available, file, onChange }: {
  available: boolean; file?: File; onChange: (file?: File) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  return <div className="feed-course-proof">
    <strong>Nachweis <small>· optional</small></strong>
    <small>{available ? 'PDF, JPG oder PNG bis 5 MB. Sichtbar für die Plattformverwaltung.'
      : 'Bitte bestätigen Sie Ihre E-Mail-Adresse, um einen Nachweis anhängen zu können.'}</small>
    {available && <div className="feed-actions">
      <label className="feed-file feed-button"><FeedIcon kind="post" />{file ? 'Datei wechseln' : 'Datei auswählen'}
        <input ref={picker} type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={event => {
          const candidate = event.currentTarget.files?.[0];
          if (!candidate) return;
          event.currentTarget.value = '';
          if (candidate.size > COURSE_PROOF_MAX_BYTES) { setError('Die Datei darf höchstens 5 MB groß sein.'); return; }
          if (!candidate.size || !/\.(pdf|jpe?g|png)$/i.test(candidate.name)) {
            setError('Bitte wählen Sie eine Datei im Format PDF, JPG oder PNG.');
            return;
          }
          setError('');
          onChange(candidate);
        }} />
      </label>
      {file && <button className="feed-button" type="button" onClick={() => {
        onChange(undefined);
        setError('');
        picker.current?.focus();
      }}>Entfernen</button>}
    </div>}
    {file && <span className="feed-course-proof-name" role="status">{file.name}</span>}
    {error && <p className="feed-error" role="alert">{error}</p>}
  </div>;
}

export async function encodeCourseProof(file: File) {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = typeof reader.result === 'string' ? reader.result.split(',', 2)[1] : undefined;
      if (value) resolve(value);
      else reject(new Error('Die Datei konnte nicht gelesen werden.'));
    };
    reader.onerror = reader.onabort = () => reject(new Error('Die Datei konnte nicht gelesen werden.'));
    reader.readAsDataURL(file);
  });
  return { name: file.name, base64 };
}

export function ProofDownload({ name, disabled, onDownload }: { name: string; disabled?: boolean; onDownload: () => void }) {
  return <div className="feed-course-proof">
    <span className="feed-course-proof-name">{name}</span>
    <div className="feed-actions">{Capacitor.isNativePlatform()
      ? <a className="feed-button" href="https://dhbw-planner.web.app/dashboard/antraege">
        <FeedIcon kind="link" />Im Web-Dashboard prüfen</a>
      : <button className="feed-button" type="button" disabled={disabled} onClick={onDownload}>
        <FeedIcon kind="post" />Nachweis herunterladen</button>}</div>
  </div>;
}

export function saveProof(file: CourseProof & { base64: string }) {
  const bytes = Uint8Array.from(atob(file.base64), char => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: file.type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
