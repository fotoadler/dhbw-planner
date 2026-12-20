import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { DualisView } from '../src/ui/DualisView';
import type { UseDualis } from '../src/ui/useDualis';

it('pairs Dualis credentials for AutoFill and waits for explicit submission', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const login = vi.fn();
  try {
    const dualis = { loginState: 'logged-out', login, prefs: {
      username: '', rememberUsername: false, rememberCredentials: false,
    } } as unknown as UseDualis;
    act(() => root.render(createElement(DualisView, { dualis, page: 'overview', site: 'RV' })));
    const form = host.querySelector('form')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    for (const [hint, value] of [['username', 'student'], ['current-password', 'test-pass']]) {
      const field = form.querySelector<HTMLInputElement>(`input[autocomplete="${hint}"]`)!;
      act(() => {
        setValue.call(field, value);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    expect(login).not.toHaveBeenCalled();
    act(() => form.querySelector('button')!.click());
    expect(login).toHaveBeenCalledExactlyOnceWith({ username: 'student', password: 'test-pass' }, false, false);
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
