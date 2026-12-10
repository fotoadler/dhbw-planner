import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  browserLocalPersistence, connectAuthEmulator, EmailAuthProvider, getMultiFactorResolver, indexedDBLocalPersistence,
  initializeAuth, linkWithCredential, onIdTokenChanged, reauthenticateWithCredential,
  sendEmailVerification, sendPasswordResetEmail, signInAnonymously, signInWithCustomToken, signInWithEmailAndPassword, signOut,
  updatePassword, updateProfile, TotpMultiFactorGenerator, type AuthError, type MultiFactorError, type MultiFactorResolver, type User,
} from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { feedConfig, feedEmailCodeEnabled, feedEmulatorHost } from './config';
import { dispatchVerification, type VerificationResult } from './verificationDelivery';

const app = initializeApp(feedConfig, 'campus-feed');
// Email/password and TOTP do not need a redirect iframe in the Capacitor WebView.
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
const functions = getFunctions(app, 'europe-west3');
auth.languageCode = 'de';

if (feedEmulatorHost) {
  connectAuthEmulator(auth, 'http://' + feedEmulatorHost + ':9099', { disableWarnings: true });
  connectFunctionsEmulator(functions, feedEmulatorHost, 5001);
} else {
  const appCheckKey = import.meta.env.VITE_CAMPUS_FEED_APP_CHECK_SITE_KEY;
  if (appCheckKey) initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(appCheckKey), isTokenAutoRefreshEnabled: true });
}

let guestPending: Promise<User> | undefined;
export async function ensureFeedUser() {
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  guestPending ??= signInAnonymously(auth).then(result => result.user).finally(() => { guestPending = undefined; });
  return guestPending;
}

export async function call<Result>(data: Record<string, unknown>) {
  await ensureFeedUser();
  const response = await httpsCallable<Record<string, unknown>, Result>(functions, 'campusFeed')(data);
  return response.data;
}

export function observeFeedAuth(handler: (user: User | null) => void) {
  return onIdTokenChanged(auth, handler);
}

export async function upgradeAccount(email: string, password: string) {
  const current = await ensureFeedUser();
  if (!current.isAnonymous) return current;
  return (await linkWithCredential(current, EmailAuthProvider.credential(email, password))).user;
}

export async function requestVerification(uid: string, useLink = false): Promise<VerificationResult> {
  const user = auth.currentUser;
  if (!user || user.isAnonymous || user.uid !== uid) throw new Error('Die Anmeldesitzung hat sich geändert.');
  if (user.emailVerified) return { kind: 'verified' };
  const sendLink = async (): Promise<VerificationResult> => {
    const current = auth.currentUser;
    if (!current || current.uid !== uid || current.email !== user.email || current.isAnonymous) {
      throw new Error('Die Anmeldesitzung hat sich geändert.');
    }
    if (current.emailVerified) return { kind: 'verified' };
    await sendEmailVerification(current);
    return { kind: 'link', resendAfter: Date.now() + 60_000 };
  };
  return feedEmailCodeEnabled && !useLink
    ? dispatchVerification(async () => (await emailVerification({ action: 'send' })).data, sendLink)
    : sendLink();
}

const emailVerification = httpsCallable<{ action: 'send' } | { action: 'verify'; code: string }, {
  verified: boolean; resendAfter?: number;
}>(functions, 'campusEmailVerification');

export async function confirmVerificationCode(uid: string, code: string) {
  const current = auth.currentUser;
  if (!current || current.uid !== uid || current.isAnonymous) throw new Error('Die Anmeldesitzung hat sich geändert.');
  await emailVerification({ action: 'verify', code });
  if (auth.currentUser?.uid !== uid) throw new Error('Die Anmeldesitzung hat sich geändert.');
  if (!(await refreshIdentity())) throw new Error('Die Bestätigung konnte nicht geladen werden.');
}

export async function refreshIdentity() {
  const current = auth.currentUser;
  if (!current || current.isAnonymous) return;
  await current.reload();
  await current.getIdToken(true);
  if (auth.currentUser?.uid !== current.uid) return;
  return current.emailVerified;
}

export async function accountLogin(email: string, password: string) {
  await auth.authStateReady();
  await guestPending;
  try {
    await signInWithEmailAndPassword(auth, email, password);
    return null;
  } catch (error) {
    return resolveTotpChallenge(error);
  }
}

function resolveTotpChallenge(error: unknown) {
  if ((error as AuthError).code !== 'auth/multi-factor-auth-required') throw error;
  const resolver = getMultiFactorResolver(auth, error as MultiFactorError);
  if (!resolver.hints.some(hint => hint.factorId === TotpMultiFactorGenerator.FACTOR_ID)) throw error;
  return resolver;
}

export async function finishTotp(resolver: MultiFactorResolver, code: string) {
  const hint = resolver.hints.find(item => item.factorId === TotpMultiFactorGenerator.FACTOR_ID);
  if (!hint) throw new Error('No TOTP factor');
  return resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code));
}

async function saveAccountPassword(user: User, password: string) {
  if (auth.currentUser?.uid !== user.uid) throw new Error('Account changed');
  await updatePassword(user, password);
}

export async function reauthenticateFeedAccount(currentPassword: string) {
  const user = auth.currentUser;
  if (!user || user.isAnonymous || !user.email) throw new Error('No signed-in account');
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
  } catch (error) {
    return resolveTotpChallenge(error);
  }
  await user.getIdToken(true);
  return null;
}

export async function changeFeedPassword(currentPassword: string, password: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('No signed-in account');
  const factor = await reauthenticateFeedAccount(currentPassword);
  if (factor) return factor;
  await saveAccountPassword(user, password);
  return null;
}

export async function recentFeedSignIn(uid: string) {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return false;
  const token = await auth.currentUser.getIdTokenResult();
  return Date.now() - Date.parse(token.authTime) < 4 * 60_000;
}

export async function finishFeedPasswordChange(resolver: MultiFactorResolver, code: string, password: string) {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) throw new Error('No signed-in account');
  const verified = await finishTotp(resolver, code);
  if (verified.user.uid !== user.uid) throw new Error('Account changed');
  await saveAccountPassword(user, password);
}

export async function accountReset(email: string) {
  await sendPasswordResetEmail(auth, email);
}

export async function accountLogout() {
  await signOut(auth);
}

export async function passkeyCall<Result>(data: Record<string, unknown>) {
  await ensureFeedUser();
  return (await httpsCallable<Record<string, unknown>, Result>(functions, 'campusPasskey')(data)).data;
}

export async function finishPasskey(customToken: string) {
  await signInWithCustomToken(auth, customToken);
}

export async function updatePrivateFeedName(displayName: string) {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) throw new Error('No signed-in account');
  await updateProfile(user, { displayName });
  await user.getIdToken(true);
}
