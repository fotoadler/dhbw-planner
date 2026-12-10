import { describe, expect, it, vi } from 'vitest';
import { DualisDocumentArchive, type DocumentCache } from '../src/dualis/documentArchive';

const first = { id: 'a', title: 'Studienbescheinigung', date: '08.12.2026', time: '09:01' };
const second = { id: 'b', title: 'Notenauszug', date: '08.12.2026', time: '08:00' };
const third = { id: 'c', title: 'Bescheinigung', date: '09.12.2026', time: '10:00' };
const base64 = btoa('%PDF-1.4\nexample');
const pdf = { title: 'Beispiel', base64 };

function memoryCache() {
  const items = new Map<string, string>();
  const cache: DocumentCache = {
    read: async (key) => items.get(key),
    has: async (key) => items.has(key),
    write: async (key, value) => { items.set(key, value); },
    remove: async (key) => { if (key === undefined) items.clear(); else items.delete(key); },
  };
  return { cache, items };
}

describe('Dualis-Dokumentenspeicher', () => {
  it('lädt von oben nach unten, teilt einen laufenden Abruf und lädt beim nächsten Abgleich nur das neue PDF', async () => {
    const { cache, items } = memoryCache();
    let firstReply!: (result: typeof pdf) => void;
    const download = vi.fn()
      .mockImplementationOnce(() => new Promise<typeof pdf>((resolve) => { firstReply = resolve; }))
      .mockResolvedValue(pdf);
    const load = vi.fn().mockResolvedValueOnce([first, second]).mockResolvedValueOnce([third, first, second]);
    const archive = new DualisDocumentArchive(load, download, cache);

    archive.refresh();
    await vi.waitFor(() => expect(archive.getSnapshot().downloading.has(first.id)).toBe(true));
    expect(download.mock.calls).toEqual([[first.id]]);
    const tapped = archive.getPdf(first);
    firstReply(pdf);
    await expect(tapped).resolves.toEqual(pdf);
    await vi.waitFor(() => expect(items.get(second.id)).toBe(base64));
    expect(download.mock.calls).toEqual([[first.id], [second.id]]);

    archive.refresh();
    await vi.waitFor(() => expect(items.get(third.id)).toBe(base64));
    expect(download.mock.calls).toEqual([[first.id], [second.id], [third.id]]);
    expect(load).toHaveBeenCalledTimes(2);
    await expect(archive.getPdf(first)).resolves.toEqual({ title: 'Studienbescheinigung · 08.12.2026', base64 });
    expect(download).toHaveBeenCalledTimes(3);
  });

  it('zeigt den gespeicherten Stand auch bei einem Verbindungsfehler', async () => {
    const { cache } = memoryCache();
    await cache.write('index', JSON.stringify([first]));
    await cache.write(first.id, base64);
    const download = vi.fn();
    const archive = new DualisDocumentArchive(async () => { throw new Error('Offline'); }, download, cache);
    archive.refresh();
    await vi.waitFor(() => expect(archive.getSnapshot().error).toContain('Lokal gespeicherte Dokumente'));
    expect(archive.getSnapshot().documents).toEqual([first]);
    await expect(archive.getPdf(first)).resolves.toMatchObject({ base64 });
    expect(download).not.toHaveBeenCalled();
  });

  it('entfernt die lokale Kopie eines nicht mehr gelisteten Dokuments', async () => {
    const { cache, items } = memoryCache();
    await cache.write('index', JSON.stringify([first, second]));
    await cache.write(first.id, base64);
    await cache.write(second.id, base64);
    const download = vi.fn();
    const archive = new DualisDocumentArchive(async () => [second], download, cache);
    archive.refresh();
    await vi.waitFor(() => expect(items.has(first.id)).toBe(false));
    expect(items.get(second.id)).toBe(base64);
    expect(download).not.toHaveBeenCalled();
  });

  it('löscht beim Abmelden den Cache und verwirft einen laufenden Download', async () => {
    const { cache, items } = memoryCache();
    let reply!: (result: typeof pdf) => void;
    const download = vi.fn(() => new Promise<typeof pdf>((resolve) => { reply = resolve; }));
    const archive = new DualisDocumentArchive(async () => [first, second], download, cache);
    archive.refresh();
    await vi.waitFor(() => expect(archive.getSnapshot().downloading.has(first.id)).toBe(true));
    const preview = archive.getPdf(first);
    await archive.close(true);
    reply(pdf);
    await expect(preview).rejects.toMatchObject({ reason: 'login-failed' });
    expect(items.size).toBe(0);
    expect(download).toHaveBeenCalledTimes(1);
  });
});
