import { useCallback, useEffect, useRef, useState } from 'react';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { PushNotifications } from '@capacitor/push-notifications';
import type { Viewer } from '../../functions/src/model';
import { feedCall } from './client';
import { feedEmulatorHost } from './config';

const supported = Capacitor.isNativePlatform() && !feedEmulatorHost;
const key = 'campus-feed-push-installation';
let installation: Promise<string> | undefined;
let deviceWrite = Promise.resolve();
let loggedOutOwner: string | undefined;

function writeDevice(change: () => Promise<void>) {
  const result = deviceWrite.then(change);
  deviceWrite = result.catch(() => {});
  return result;
}

function installationId() {
  installation ??= Preferences.get({ key }).then(async ({ value }) => {
    if (value) return value;
    const id = crypto.randomUUID();
    await Preferences.set({ key, value: id });
    return id;
  }).catch(error => { installation = undefined; throw error; });
  return installation;
}

export async function removeFeedPushDevice(owner?: string) {
  if (!supported || !owner) return;
  loggedOutOwner = owner;
  await Promise.allSettled([
    writeDevice(async () => {
      const { value } = await Preferences.get({ key });
      if (value) await feedCall('removePushDevice', { id: value, owner });
    }),
    PushNotifications.unregister(),
  ]);
}

export function useFeedNotifications(viewer: Viewer | null, active: boolean, openPost: (id: string) => void,
  identityUid?: string, courseKey?: string | null) {
  const [problem, setProblem] = useState('');
  const uid = identityUid ?? viewer?.uid;
  const callbacks = useRef({ uid, openPost, courseKey });
  callbacks.current = { uid, openPost, courseKey };
  const pending = useRef<{ uid: string; courseKey?: string | null; work: Promise<void> }>();
  const prompted = useRef(false);
  const last = useRef<{ uid: string; courseKey?: string | null; at: number }>();
  const listening = useRef<Promise<unknown>>();

  const register = useCallback(function registerDevice(prompt = false): Promise<void> {
    const { uid, courseKey } = callbacks.current;
    if (!supported || !uid || uid === loggedOutOwner) return Promise.resolve();
    const running = pending.current;
    if (running) {
      return prompt || uid !== running.uid || courseKey !== running.courseKey
        ? running.work.then(() => registerDevice(prompt && callbacks.current.uid === uid)) : running.work;
    }
    const work = (async () => {
      try {
        await listening.current;
        let permission = (await PushNotifications.checkPermissions()).receive;
        if (prompt && (permission === 'prompt' || permission === 'prompt-with-rationale')) {
          prompted.current = true;
          permission = (await PushNotifications.requestPermissions()).receive;
        }
        if (permission !== 'granted') {
          if (permission === 'denied') setProblem('Erlaube Mitteilungen für DHBW Planner in den Geräteeinstellungen.');
          return;
        }
        if (!prompt && last.current?.uid === uid && last.current.courseKey === courseKey
          && Date.now() - last.current.at < 300_000) return;
        await PushNotifications.register();
      } catch {
        setProblem('Dieses Gerät konnte für Feed-Mitteilungen noch nicht angemeldet werden.');
      }
    })().finally(() => { pending.current = undefined; });
    pending.current = { uid, courseKey, work };
    return work;
  }, []);

  useEffect(() => {
    if (!supported) return;
    let current = true;
    const listeners = [
      PushNotifications.addListener('registration', async ({ value }) => {
        const owner = callbacks.current.uid;
        if (!owner || !current) return;
        try {
          await writeDevice(async () => {
            const id = await installationId();
            if (!current || loggedOutOwner === owner || callbacks.current.uid !== owner) return;
            const courseKey = callbacks.current.courseKey;
            await feedCall('registerPushDevice', { id, owner, token: value, courseKey });
            if (current && loggedOutOwner !== owner) { last.current = { uid: owner, courseKey, at: Date.now() }; setProblem(''); }
          });
        } catch {
          if (current) setProblem('Dieses Gerät konnte für Feed-Mitteilungen noch nicht angemeldet werden.');
        }
      }),
      PushNotifications.addListener('registrationError', () => {
        if (current) setProblem('Dieses Gerät konnte für Feed-Mitteilungen noch nicht angemeldet werden.');
      }),
      PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
        const id: unknown = notification.data?.campusFeedPostId;
        if (typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id)) callbacks.current.openPost(id);
      }),
      App.addListener('appStateChange', ({ isActive }) => {
        if (isActive && callbacks.current.uid) void register();
      }),
    ];
    const channel = Capacitor.getPlatform() === 'android'
      ? PushNotifications.createChannel({ id: 'campus-feed', name: 'Campus-Feed', importance: 4, vibration: true }).catch(() => {})
      : Promise.resolve();
    listening.current = Promise.all([channel, ...listeners]);
    // Attach the rejection handler even before there is a viewer or a permission request.
    void listening.current.catch(() => {});
    return () => {
      current = false;
      listeners.forEach(listener => { void listener.then(handle => handle.remove()).catch(() => {}); });
      listening.current = undefined;
    };
  }, [register]);

  const followed = viewer?.follows.length ?? 0;
  const enabled = viewer?.push?.enabled !== false;
  const hasViewer = !!viewer;
  const coursePush = !!courseKey && !viewer?.push?.mutedCourses?.includes(courseKey);
  useEffect(() => {
    if (loggedOutOwner && uid !== loggedOutOwner) loggedOutOwner = undefined;
    if (uid && (active || courseKey !== undefined)) {
      void register(Boolean(active && hasViewer && (followed || coursePush) && enabled && !prompted.current));
    }
  }, [active, uid, followed, enabled, courseKey, coursePush, hasViewer, register]);

  return { problem, request: () => register(true) };
}
