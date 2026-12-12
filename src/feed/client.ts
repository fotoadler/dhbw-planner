import type { ChannelArchive, PlatformChannel, PlatformCourses, PublishingMembersPage, AccountChannelRole, AccountDirectoryPage, ChannelLabel, ChannelRole, ChannelRoleChange, DirectoryAccount, ProfileReviewLog, Application, Attendee, CourseApplication, CourseProof, CourseReviewLog, FeedCourse, ProfileTeam, ProfileMember, CalendarRegistration, FeedPage, FeedPushPreferences, Photo, Post, Profile, PublicProfileDirectoryEntry, Viewer } from '../../functions/src/model';
import type { ModerationPage } from '../../functions/src/model';
import type { UsageCounts } from '../../functions/src/usageModel';
import type { BlockedSubject, SafetyReport } from '../../functions/src/model';

interface Result {
  deleteAccount: { ok: true };
  acceptCommunityRules: { ok: true };
  blockedSubjects: BlockedSubject[];
  blockSubject: { ok: true };
  unblockSubject: { ok: true };
  reportSubject: { ok: true };
  safetyReports: SafetyReport[];
  reviewSafetyReport: { ok: true };
  publicationFilter: string[];
  usageDashboard: UsageCounts;
  recordUsage: { ok: true };
  viewer: Viewer;
  adminAccounts: AccountDirectoryPage;
  adminAccountRoles: { account: DirectoryAccount; roles: AccountChannelRole[] };
  adminPlatformChannels: PlatformChannel[];
  adminPlatformCourses: PlatformCourses;
  adminPublishingMembers: PublishingMembersPage;
  adminSetPublishingRole: { changed: boolean; role: ChannelRole | null };
  adminUpdateChannel: Profile;
  adminArchiveChannel: ChannelArchive;
  adminRestoreChannel: { ok: true };
  adminRenameCourse: FeedCourse;
  courseDisplayName: string | null;
  adminChannels: ChannelLabel[];
  publicProfileDirectory: PublicProfileDirectoryEntry[];
  adminSetChannelRole: { changed: boolean; role: ChannelRole | null };
  adminChannelRoleLog: ChannelRoleChange[];
  adminProfileReviewLog: ProfileReviewLog[];
  adminCourseReviewLog: CourseReviewLog[];
  profileTeam: ProfileTeam;
  searchMembers: ProfileMember[];
  channelMembers: { list: ProfileMember[]; after: string | null };
  addChannelEditor: { added: boolean };
  requestMembership: { ok: true };
  decideMembership: { ok: true };
  changeMember: { ok: true };
  offerTransfer: { ok: true };
  resolveTransfer: { ok: true };
  recoverProfile: { ok: true };
  applyCourses: Viewer;
  courseCatalog: FeedCourse[];
  courseReviews: Array<CourseApplication & { id: string }>;
  downloadCourseProof: CourseProof & { base64: string };
  downloadProfileProof: CourseProof & { base64: string };
  reviewCourses: { ok: true };
  apply: Viewer;
  profile: Profile;
  profiles: { list: Profile[]; after: string | null; recent?: Profile[] };
  profileUpdates: { checkedAt: number; latestAt: number; latestOwnedAt?: number };
  following: Profile[];
  follow: string[];
  setPush: FeedPushPreferences;
  setProfilePush: FeedPushPreferences;
  setCoursePush: FeedPushPreferences;
  registerPushDevice: { ok: true };
  removePushDevice: { ok: true };
  updateProfile: Profile;
  adminSetProfileCampuses: Profile;
  updatePrivateProfile: Profile;
  feed: FeedPage;
  managedPosts: FeedPage;
  post: Post;
  archived: Post[];
  savePost: { id: string };
  saveCoursePost: { id: string };
  archive: { ok: true };
  reportPost: { duplicate: boolean; hidden: boolean };
  postReports: ModerationPage;
  reviewPostReport: { ok: true };
  like: number;
  subscribe: { ok: true };
  registrations: CalendarRegistration[];
  attendees: { list: Attendee[]; after: string | null };
  upload: Photo;
  reviews: Application[];
  review: { ok: true };
}

export async function feedCall<K extends keyof Result>(action: K, data: Record<string, unknown> = {}): Promise<Result[K]> {
  const fields = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
  return (await import('./firebase')).call<Result[K]>({ ...fields, action });
}

export function feedError(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential' || code === 'auth/user-not-found') return 'E-Mail oder Passwort stimmt nicht.';
  if (code === 'auth/email-already-in-use' || code === 'auth/credential-already-in-use') return 'Es gibt schon ein Konto mit dieser E-Mail-Adresse. Melde dich damit an.';
  if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') return 'Wähle ein Passwort mit mindestens acht Zeichen.';
  if (code === 'auth/network-request-failed' || code === 'functions/unavailable') return 'Die Verbindung zum Feed ist gerade unterbrochen.';
  if (code === 'auth/too-many-requests') return 'Zu viele Versuche. Bitte später erneut versuchen.';
  if (code === 'auth/multi-factor-auth-required') return 'Für dieses Konto ist eine zusätzliche Bestätigung erforderlich.';
  if (code === 'auth/invalid-verification-code') return 'Der eingegebene Bestätigungscode stimmt nicht.';
  if (code === 'passkey/native' && error instanceof Error) return error.message;
  if (code.startsWith('functions/') && code !== 'functions/internal' && error instanceof Error) return error.message;
  return 'Das hat gerade nicht geklappt. Bitte erneut versuchen.';
}

export async function prepareFeedPhoto(file: File, avatar = false) {
  if (!file.type.startsWith('image/')) throw new Error('Kein Bild');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, (avatar ? 480 : 1400) / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Bild kann nicht verarbeitet werden');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.84, 0.69, 0.55, 0.4]) {
      const base64 = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (base64 && base64.length <= (avatar ? 185_000 : 1_000_000)) return base64;
    }
    throw new Error('Bild ist zu groß');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadFeedPhoto(file: File, alt = '', avatar = false) {
  let base64: string;
  try {
    base64 = await prepareFeedPhoto(file, avatar);
  } catch {
    throw Object.assign(new Error('Das Bild konnte nicht gelesen werden. Bitte ein anderes Foto auswählen.'), { code: 'functions/invalid-argument' });
  }
  return feedCall('upload', { base64, alt });
}
