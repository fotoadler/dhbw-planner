import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { EmailVerificationCode, type VerificationAccount } from '../src/feed/EmailVerificationCode';
import { dispatchVerification } from '../src/feed/verificationDelivery';

it.each(['functions/unavailable', 'functions/resource-exhausted'])('requests a Firebase link on marked %s failures', async code => {
  const sendCode = vi.fn().mockRejectedValue({ code, details: { useVerificationLink: true } });
  const sendLink = vi.fn().mockResolvedValue({ kind: 'link' });
  await expect(dispatchVerification(sendCode, sendLink)).resolves.toEqual({ kind: 'link' });
  expect(sendLink).toHaveBeenCalledOnce();
});

it('sends a successful code without also requesting a link', async () => {
  const sendLink = vi.fn();
  await expect(dispatchVerification(async () => ({ verified: false, resendAfter: 123 }), sendLink))
    .resolves.toEqual({ kind: 'code', resendAfter: 123 });
  expect(sendLink).not.toHaveBeenCalled();
});

it('preserves the account cooldown and authorization errors', async () => {
  const sendLink = vi.fn();
  for (const error of [{ code: 'functions/resource-exhausted' }, { code: 'functions/permission-denied', details: { useVerificationLink: true } }]) {
    await expect(dispatchVerification(async () => { throw error; }, sendLink)).rejects.toBe(error);
  }
  expect(sendLink).not.toHaveBeenCalled();
});

it('shows the code immediately, submits all six digits and switches to link instructions when requested', async () => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const onVerified = vi.fn();
  const account: VerificationAccount = {
    identity: { uid: 'verification-user', anonymous: false, email: 'mail@example.test', verified: false },
    refresh: vi.fn(), sendVerification: vi.fn(), confirmVerification: vi.fn(),
    verificationDelivery: { uid: 'verification-user', status: 'sending' },
  };
  try {
    act(() => root.render(createElement(EmailVerificationCode, { account, onVerified })));
    const field = container.querySelector('input')!;
    expect(field.autocomplete).toBe('one-time-code');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(field, '12345');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(account.confirmVerification).not.toHaveBeenCalled();
    await act(async () => {
      setValue.call(field, '123456');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(account.confirmVerification).toHaveBeenCalledExactlyOnceWith('verification-user', '123456');
    expect(onVerified).toHaveBeenCalledOnce();
    act(() => root.render(createElement(EmailVerificationCode, {
      account: { ...account, verificationDelivery: { uid: 'verification-user', status: 'requested', channel: 'link' } },
    })));
    expect(container.querySelector('input')).toBeNull();
    expect(container).toHaveProperty('textContent', expect.stringContaining('Öffne den Bestätigungslink in der E-Mail an'));
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

it('replaces a partial input with a copied code and submits leading zeroes intact', async () => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const account: VerificationAccount = {
    identity: { uid: 'verification-user', anonymous: false, email: 'mail@example.test', verified: false },
    refresh: vi.fn(), sendVerification: vi.fn(), confirmVerification: vi.fn(), verificationDelivery: undefined,
  };
  try {
    act(() => root.render(createElement(EmailVerificationCode, { account })));
    const field = container.querySelector('input')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(field, '9');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', { value: { getData: () => '0 2 4 6 6 7' } });
    await act(async () => { field.dispatchEvent(paste); });
    expect(paste.defaultPrevented).toBe(true);
    expect(account.confirmVerification).toHaveBeenCalledExactlyOnceWith('verification-user', '024667');
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
