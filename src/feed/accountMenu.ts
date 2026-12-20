import type { CampusFeedAccount } from './useCampusFeed';

const items = {
  login: { id: 'login', title: 'Anmelden', icon: 'person' },
  register: { id: 'register', title: 'Konto erstellen', icon: 'plus' },
  courses: { id: 'courses', title: 'Schreibrechte für Kurse', icon: 'calendar' },
  profileList: { id: 'profileList', title: 'Meine Kanäle', icon: 'person' },
  notifications: { id: 'notifications', title: 'Feed-Mitteilungen', icon: 'bell' },
  account: { id: 'account', title: 'Konto', icon: 'settings' },
} as const;

export type FeedAccountItem = typeof items[keyof typeof items];

export function feedAccountItems({ identity }: CampusFeedAccount): FeedAccountItem[] {
  if (!identity || identity.anonymous) return [items.register, items.login, items.notifications];
  return [items.profileList, items.courses, items.account];
}
