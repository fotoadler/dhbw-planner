// Let Android Back dismiss a feature preview before its settings/purchase parent.
const previews: Array<() => void> = [];
const listeners = new Set<() => void>();

export const hasSupportPreview = () => previews.length > 0;

export function subscribeToSupportPreview(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function registerSupportPreview(close: () => void) {
  const wasOpen = hasSupportPreview();
  previews.push(close);
  if (!wasOpen) listeners.forEach((listener) => listener());
  return () => {
    const index = previews.lastIndexOf(close);
    if (index < 0) return;
    previews.splice(index, 1);
    if (!hasSupportPreview()) listeners.forEach((listener) => listener());
  };
}

export function closeSupportPreview(): boolean {
  const close = previews[previews.length - 1];
  if (!close) return false;
  close();
  return true;
}
