import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
  AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON,
} from '@simplewebauthn/browser';

type PasskeyOptions = PublicKeyCredentialCreationOptionsJSON | PublicKeyCredentialRequestOptionsJSON;
const nativeAccount = registerPlugin<{
  performPasskey(input: { action: 'register' | 'login'; options: PasskeyOptions }): Promise<{
    credential: RegistrationResponseJSON | AuthenticationResponseJSON;
  }>;
  pasteCode(): Promise<{ text: string }>;
  savePassword(input: { email: string; password: string }): Promise<void>;
}>('FeedAccount');

export const nativeFeedAccountAvailable = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('FeedAccount');
export const pasteNativeCode = async () => (await nativeAccount.pasteCode()).text;

export function offerPasswordSave(email: string, password: string) {
  if (nativeFeedAccountAvailable) void nativeAccount.savePassword({ email, password }).catch(() => {});
}

export async function performNativePasskey(action: 'register' | 'login') {
  const { passkeyCall, finishPasskey } = await import('./firebase');
  const platform = Capacitor.getPlatform();
  const { options } = await passkeyCall<{ options: PasskeyOptions }>({ action: action + 'Options', platform });
  let response;
  try {
    ({ credential: response } = await nativeAccount.performPasskey({ action, options }));
  } catch (error) {
    const nativeError = error as { code?: string; message?: string };
    if (nativeError?.code === 'CANCELLED') return false;
    if (nativeError?.message) throw Object.assign(new Error(nativeError.message), { code: 'passkey/native' });
    throw error;
  }

  if (action === 'register') await passkeyCall({ action: 'registerFinish', platform, response });
  else {
    const { customToken } = await passkeyCall<{ customToken: string }>({ action: 'loginFinish', platform, response });
    await finishPasskey(customToken);
  }
  return true;
}
