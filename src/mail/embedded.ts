import { Capacitor } from '@capacitor/core';
import { EmbeddedMail } from '@dhbw/capacitor-embedded-mail';

export function isEmbeddedMailAvailable(): boolean {
  return Capacitor.isNativePlatform();
}

export function openEmbeddedMail(url: string, nativeNavigation = false, dark = false): Promise<void> {
  return EmbeddedMail.open({
    url,
    dark,
    bottomInset: nativeNavigation ? 0 : 58,
    extendsBackground: nativeNavigation,
  });
}

export function closeEmbeddedMail(): Promise<void> {
  return isEmbeddedMailAvailable() ? EmbeddedMail.close() : Promise.resolve();
}

type Presentation = { fraction: number; active: boolean };
let pending: Presentation | undefined;
let sending = false;

export function moveEmbeddedMail(fraction: number, active: boolean) {
  if (!isEmbeddedMailAvailable()) return;
  pending = { fraction, active };
  if (sending) return;
  const send = async () => {
    sending = true;
    try {
      // Keep at most one crossing of the native bridge in flight. During a quick
      // drag only the most recent unsent position still belongs on screen.
      while (pending) {
        const next = pending;
        pending = undefined;
        await EmbeddedMail.move(next).catch(() => {});
      }
    } finally {
      sending = false;
    }
  };
  void send();
}
