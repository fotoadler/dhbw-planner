import { Capacitor } from '@capacitor/core';
import { EmbeddedMail } from '@dhbw/capacitor-embedded-mail';

export function isEmbeddedMailAvailable(): boolean {
  return Capacitor.isNativePlatform();
}

export function openEmbeddedMail(url: string, nativeNavigation = false): Promise<void> {
  return EmbeddedMail.open({
    url,
    bottomInset: nativeNavigation ? 0 : 58,
    extendsBackground: nativeNavigation,
  });
}

export function closeEmbeddedMail(): Promise<void> {
  return isEmbeddedMailAvailable() ? EmbeddedMail.close() : Promise.resolve();
}
