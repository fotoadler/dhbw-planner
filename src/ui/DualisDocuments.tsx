import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { DualisError } from '../dualis/client';
import { dualisDocumentPlugin, type DualisDocumentArchive } from '../dualis/documentArchive';
import type { DualisDocument } from '../dualis/types';
import { DualisRefreshButton } from './DualisRefreshButton';

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof DualisError && error.reason !== 'network' ? error.message : fallback;
}

export function DualisDocuments({ archive }: { archive: DualisDocumentArchive }) {
  const { documents, loading, downloading, error: listError } = useSyncExternalStore(archive.subscribe, archive.getSnapshot);
  const [opening, setOpening] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [webPreview, setWebPreview] = useState<{ title: string; url: string } | null>(null);
  const lifetime = useRef<AbortController | null>(null);
  const downloadInProgress = useRef(false);
  const previewDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    archive.refresh();
    return () => controller.abort();
  }, [archive]);

  useEffect(() => {
    if (!webPreview) return;
    previewDialog.current?.showModal();
    return () => URL.revokeObjectURL(webPreview.url);
  }, [webPreview]);

  async function openDocument(document: DualisDocument) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || downloadInProgress.current) return;
    downloadInProgress.current = true;
    setOpening(document.id);
    setPreviewError(null);
    try {
      const pdf = await archive.getPdf(document);
      if (signal.aborted) return;
      if (Capacitor.isNativePlatform()) {
        await dualisDocumentPlugin.open(pdf);
      } else {
        const bytes = Uint8Array.from(atob(pdf.base64), (char) => char.charCodeAt(0));
        setWebPreview({ title: pdf.title, url: URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })) });
      }
    } catch (error) {
      if (!signal.aborted) setPreviewError(errorMessage(error, 'Das Dokument konnte nicht geöffnet werden.'));
    } finally {
      downloadInProgress.current = false;
      if (!signal.aborted) setOpening(null);
    }
  }

  return (
    <section aria-labelledby="dualis-documents-title">
      <div className="dualis__sectionhead">
        <h2 id="dualis-documents-title">Meine Dokumente</h2>
        <DualisRefreshButton disabled={loading || Boolean(opening)} onClick={archive.refresh} />
      </div>
      {listError && <p role="alert" className="dualis__notice">{listError}</p>}
      {previewError && <p role="alert" className="dualis__notice">{previewError}</p>}
      {loading && documents === null && <p role="status" className="dayview__empty">Dokumente werden geladen …</p>}
      {!loading && documents?.length === 0 && !listError && <p className="dayview__empty">Keine Dokumente vorhanden.</p>}
      {documents && documents.length > 0 && (
        <ul className="dualis-documents">
          {documents.map((document) => {
            const busy = opening === document.id || downloading.has(document.id);
            return (
              <li key={document.id}>
                <button type="button" className="dualis-document" disabled={Boolean(opening)}
                  aria-busy={busy || undefined} onClick={() => void openDocument(document)}>
                  <span className="dualis-document__icon" aria-hidden="true" />
                  <span className="dualis-document__main">
                    <strong>{document.title}</strong>
                    <small>{[document.date, document.time].filter(Boolean).join(' · ')}</small>
                  </span>
                  {busy
                    ? <span className="dualis-document__spinner" aria-hidden="true" />
                    : <span aria-hidden="true">›</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {webPreview && (
        <dialog className="dualis-document-preview" ref={previewDialog} onClose={() => setWebPreview(null)}>
          <div className="dualis__sectionhead">
            <h2>{webPreview.title}</h2>
            <button type="button" className="dualis__textbtn" onClick={() => previewDialog.current?.close()}>Schließen</button>
          </div>
          <iframe title={webPreview.title} src={webPreview.url} />
          <a className="dualis__textbtn" href={webPreview.url} download={`${webPreview.title}.pdf`}>PDF speichern</a>
        </dialog>
      )}
    </section>
  );
}
