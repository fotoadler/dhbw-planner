import { Capacitor, registerPlugin } from '@capacitor/core';
import { DualisError } from './client';
import type { DualisDocument, DualisDocumentPdf } from './types';

interface CachePath {
  scope: string;
  key: string;
}

export const dualisDocumentPlugin = registerPlugin<{
  open(options: DualisDocumentPdf): Promise<void>;
  cacheRead(options: CachePath & { existsOnly?: boolean }): Promise<{ exists: boolean; value?: string }>;
  cacheWrite(options: CachePath & { value: string }): Promise<void>;
  cacheRemove(options: { scope: string; key?: string }): Promise<void>;
}>('DualisDocumentPreview');

export interface DocumentCache {
  read(key: string): Promise<string | undefined>;
  has(key: string): Promise<boolean>;
  write(key: string, value: string): Promise<void>;
  remove(key?: string): Promise<void>;
}

async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function nativeDocumentCache(account: string): DocumentCache | undefined {
  if (!Capacitor.isNativePlatform() || !globalThis.crypto?.subtle) return undefined;

  const scope = digest(account);
  const path = async (key: string): Promise<CachePath> => ({
    scope: await scope,
    key: key === INDEX ? key : await digest(key),
  });
  return {
    read: async (key) => (await dualisDocumentPlugin.cacheRead(await path(key))).value,
    has: async (key) => (await dualisDocumentPlugin.cacheRead({ ...await path(key), existsOnly: true })).exists,
    write: async (key, value) => dualisDocumentPlugin.cacheWrite({ ...await path(key), value }),
    remove: async (key) => dualisDocumentPlugin.cacheRemove(key === undefined ? { scope: await scope } : await path(key)),
  };
}

const INDEX = 'index';

interface ArchiveState {
  documents: DualisDocument[] | null;
  loading: boolean;
  downloading: ReadonlySet<string>;
  error: string | null;
}

function readIndex(json: string | undefined): DualisDocument[] | null {
  if (!json) return null;
  const rows: unknown = JSON.parse(json);
  if (!Array.isArray(rows)) return null;
  return rows.filter((row): row is DualisDocument => !!row && typeof row === 'object' &&
    ['id', 'title', 'date', 'time'].every((key) => typeof row[key] === 'string'));
}

export class DualisDocumentArchive {
  private state: ArchiveState = { documents: null, loading: true, downloading: new Set(), error: null };
  private listeners = new Set<() => void>();
  private pending = new Map<string, Promise<DualisDocumentPdf>>();
  private storageWrites = Promise.resolve();
  private refreshTask: Promise<void> | undefined;
  private prefetchTask = Promise.resolve();
  private closed = false;

  constructor(
    private load: () => Promise<DualisDocument[]>,
    private download: (id: string) => Promise<DualisDocumentPdf>,
    private cache?: DocumentCache,
  ) {}

  getSnapshot = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  refresh = () => {
    if (this.closed || this.refreshTask) return;
    this.refreshTask = this.refreshList().finally(() => { this.refreshTask = undefined; });
  };

  private async refreshList(): Promise<void> {
    this.update({ loading: true, error: null });
    if (this.state.documents === null && this.cache) {
      const stored = await this.cache.read(INDEX).then(readIndex).catch(() => null);
      if (stored) this.update({ documents: stored });
    }
    if (this.closed) return;
    try {
      const documents = await this.load();
      if (this.closed) return;
      const previous = this.state.documents ?? [];
      this.update({ documents, loading: false });
      const cache = this.cache;
      if (!cache) return;

      const currentIds = new Set(documents.map(({ id }) => id));
      void this.write(async () => {
        for (const { id } of previous) {
          if (!currentIds.has(id)) await cache.remove(id).catch(() => {});
        }
        await cache.write(INDEX, JSON.stringify(documents));
      });
      this.prefetchTask = this.prefetchTask.then(async () => {
        for (const document of documents) {
          if (this.closed || this.state.documents !== documents) break;
          if (await cache.has(document.id).catch(() => false)) continue;
          if (this.closed || this.state.documents !== documents) break;
          await this.fetchPdf(document).catch(() => {});
        }
      });
    } catch (error) {
      this.update({
        loading: false,
        error: this.state.documents !== null && this.cache
          ? 'Der Abgleich mit Dualis ist fehlgeschlagen. Lokal gespeicherte Dokumente kannst du weiterhin öffnen.'
          : (error instanceof DualisError && error.reason !== 'network' ? error.message : 'Die Dokumentenliste ist gerade nicht erreichbar.'),
      });
    }
  }

  async getPdf(document: DualisDocument): Promise<DualisDocumentPdf> {
    this.ensureOpen();
    const base64 = await this.cache?.read(document.id).catch(() => undefined);
    this.ensureOpen();
    if (base64?.startsWith('JVBERi0')) {
      return { title: [document.title, document.date].filter(Boolean).join(' · '), base64 };
    }
    return this.fetchPdf(document);
  }

  private fetchPdf(document: DualisDocument): Promise<DualisDocumentPdf> {
    this.ensureOpen();
    const { id } = document;
    const existing = this.pending.get(id);
    if (existing) return existing;

    const task = this.download(id).then(async (pdf) => {
      this.ensureOpen();
      const cache = this.cache;
      if (cache) {
        await this.write(async () => {
          if (this.state.documents?.some((item) => item.id === id)) await cache.write(id, pdf.base64);
        });
      }
      this.ensureOpen();
      return pdf;
    }).finally(() => {
      this.pending.delete(id);
      this.update({ downloading: new Set(this.pending.keys()) });
    });
    this.pending.set(id, task);
    this.update({ downloading: new Set(this.pending.keys()) });
    return task;
  }

  async close(clear = false): Promise<void> {
    this.closed = true;
    await this.storageWrites;
    if (clear) await this.cache?.remove().catch(() => {});
  }

  private write(operation: () => Promise<void>): Promise<void> {
    this.storageWrites = this.storageWrites.then(async () => {
      if (!this.closed) await operation();
    }).catch(() => {});
    return this.storageWrites;
  }

  private ensureOpen(): void {
    if (this.closed) throw new DualisError('Die Dualis-Sitzung wurde beendet.', 'login-failed');
  }

  private update(changes: Partial<ArchiveState>): void {
    if (this.closed) return;
    this.state = { ...this.state, ...changes };
    this.listeners.forEach((listener) => listener());
  }
}
