export const feedEmulatorHost: string | undefined = import.meta.env.VITE_CAMPUS_FEED_EMULATOR_HOST?.trim() || undefined;
export const feedConfig = feedEmulatorHost ? {
  apiKey: 'emulator-only', projectId: 'demo-campus-feed',
  authDomain: 'demo-campus-feed.firebaseapp.com', storageBucket: 'demo-campus-feed.appspot.com',
  appId: '1:100000000000:web:campusfeed',
} : {
  apiKey: import.meta.env.VITE_CAMPUS_FEED_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_CAMPUS_FEED_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_CAMPUS_FEED_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_CAMPUS_FEED_FIREBASE_STORAGE_BUCKET,
  appId: import.meta.env.VITE_CAMPUS_FEED_FIREBASE_APP_ID,
};

export const feedEnabled = Boolean(feedEmulatorHost || (
  import.meta.env.VITE_CAMPUS_FEED_ENABLED === 'true' && Object.values(feedConfig).every(Boolean)
));
export const feedEmailCodeEnabled = Boolean(feedEmulatorHost || (feedEnabled && import.meta.env.VITE_CAMPUS_EMAIL_CODE_ENABLED !== 'false'));

export function feedMediaUrl(original: string) {
  if (!feedEmulatorHost || !original.startsWith('https://firebasestorage.googleapis.com/')) return original;
  return 'http://' + feedEmulatorHost + ':9199' + new URL(original).pathname + new URL(original).search;
}
