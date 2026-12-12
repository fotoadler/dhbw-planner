export const CAMPUS_NAMES = {
  RV: 'Ravensburg', FN: 'Friedrichshafen', MGH: 'Bad Mergentheim', HDH: 'Heidenheim',
  HN: 'Heilbronn', HORB: 'Horb', KA: 'Karlsruhe', LÖR: 'Lörrach', MA: 'Mannheim',
  MOS: 'Mosbach', STG: 'Stuttgart', VS: 'Villingen-Schwenningen', CAS: 'DHBW CAS',
} as const;

export type Campus = keyof typeof CAMPUS_NAMES;
export type CampusSelection = 'all' | Campus[];
export type ContactKind = 'email' | 'phone' | 'none';
export const PROFILE_NEW_MS = 7 * 86_400_000;
export const PROFILE_HANDLE_PATTERN = /^[a-z0-9][a-z0-9._]{2,29}$/;

export function normalizeProfileHandle(value: string) {
  return value.trim().replace(/^@/, '').toLowerCase();
}

export type ProfileStatus = 'unverified' | 'pending' | 'approved' | 'declined';

export interface Photo {
  path: string;
  url: string;
  alt: string;
}

export interface Profile {
  id: string;
  name: string;
  bio: string;
  website: string;
  campuses: CampusSelection;
  avatar?: Photo | null;
  handle?: string;
  platform?: boolean;
  phase?: string;
  newAt?: number;
}

export interface Application {
  id: string;
  name: string;
  campuses: CampusSelection;
  reason: string;
  phase?: string;
  email: string;
  status: ProfileStatus;
  comment?: string;
  proof?: CourseProof;
}

export interface FeedPushPreferences {
  enabled: boolean;
  mutedProfiles: string[];
  mutedCourses?: string[];
}

export interface Viewer {
  uid: string;
  follows: string[];
  push?: FeedPushPreferences;
  application: Application | null;
  canReview: boolean;
  canViewUsage?: boolean;
  profileSetupRequired: boolean;
  accountVerified?: boolean;
  rulesAccepted?: boolean;
  visibilityRevision?: number;
  applications?: Application[];
  managedProfiles?: ManagedProfile[];
  privateProfile?: Profile | null;
  courseApplication?: CourseApplication | null;
  courses?: FeedCourse[];
  courseAuthorName?: string;
  transfers?: ProfileTransfer[];
}

export type PostKind = 'text' | 'photo' | 'event';
export interface CampusEvent {
  startsAt: number;
  endsAt: number | null;
  place: string;
  contact: ContactKind;
}
export interface PostDraft {
  kind: PostKind;
  title: string;
  text: string;
  link: string;
  photos: Photo[];
  event: CampusEvent | null;
}
export interface Post extends PostDraft {
  id: string;
  author: Profile;
  publishedAt: number;
  likes: number;
  liked: boolean;
  archived: boolean;
  signupCount: number;
  course?: FeedCourse | null;
  courses?: FeedCourse[];
  canManage?: boolean;
  moderationHidden?: boolean;
}
export const POST_REPORT_REASONS = {
  spam: 'Spam oder Werbung', abuse: 'Beleidigung oder Belästigung', misleading: 'Irreführender Inhalt', other: 'Sonstiges',
} as const;
export type PostReportReason = keyof typeof POST_REPORT_REASONS;
export type PostReportSample = { reason: PostReportReason; detail: string; at: number };
export type SafetyTarget = { kind: 'channel' | 'author'; id: string };
export type BlockedSubject = { key: string; kind: SafetyTarget['kind']; name: string };
export type SafetyReport = BlockedSubject & { count: number; hidden: boolean; reports: PostReportSample[] };
export interface ModerationEntry {
  id: string;
  count: number;
  hidden: boolean;
  reports: PostReportSample[];
  post: Post | null;
}
export interface ModerationPage {
  entries: ModerationEntry[];
  cursor: { id: string; updatedAt: number } | null;
}
export interface FeedChanges {
  revision: number;
  posts: Post[];
  removed: string[];
}
export interface FeedPage {
  changes?: FeedChanges;
  posts: Post[];
  cursor: { publishedAt: number; id: string } | null;
}
export interface CalendarRegistration {
  id: string;
  title: string;
  profile: string;
  startsAt: number;
  endsAt: number | null;
  place: string;
}
export interface Attendee {
  name: string;
  contact: string;
  kind: ContactKind;
}

export type ProfileRole = 'owner' | 'manager' | 'writer';
export interface ManagedProfile {
  profile: Profile;
  role: ProfileRole;
  setupRequired: boolean;
}
export interface CourseChoice {
  site: Campus;
  id: number;
}
export interface FeedCourse extends CourseChoice {
  key: string;
  name: string;
  degree: string;
}
export const COURSE_PROOF_MAX_BYTES = 5_000_000;
export interface CourseProof {
  name: string;
  type: 'application/pdf' | 'image/jpeg' | 'image/png';
  size: number;
}
export interface CourseApplication {
  name: string;
  email: string;
  reason: string;
  courses: FeedCourse[];
  approvedCourses?: FeedCourse[];
  status: ProfileStatus;
  comment?: string;
  proof?: CourseProof;
}
export interface ProfileMember {
  name?: string;
  uid: string;
  email: string;
  role: ProfileRole;
}
export interface MembershipRequest {
  name?: string;
  uid: string;
  email: string;
  reason: string;
  status: 'pending' | 'approved' | 'declined';
}
export interface ProfileTransfer {
  profileId: string;
  name: string;
  targetUid: string;
  targetEmail: string;
}
export interface ProfileTeam {
  role?: ProfileRole;
  requests: MembershipRequest[];
  members: ProfileMember[];
  ownRequest?: MembershipRequest['status'];
  transfer?: ProfileTransfer;
}

export interface DirectoryAccount {
  uid: string;
  name: string;
  email: string;
  disabled: boolean;
  verified: boolean;
}

export interface AccountDirectoryPage {
  accounts: DirectoryAccount[];
  after: string | null;
}

export type ChannelRole = Exclude<ProfileRole, 'owner'>;
export type PublisherTarget = { kind: 'profile'; id: string } | { kind: 'course'; key: string };

export interface PublishingMember extends ProfileMember {
  unavailable?: 'disabled' | 'unverified' | 'missing';
}

export interface PublishingMembersPage {
  owner: PublishingMember | null;
  list: PublishingMember[];
  after: string | null;
}

export interface ChannelLabel {
  id: string;
  name: string;
  handle?: string;
}

export type PublicProfileDirectoryEntry = Pick<Profile, 'id' | 'name' | 'handle' | 'campuses' | 'avatar' | 'platform' | 'phase'>;

export interface PlatformChannel {
  profile: PublicProfileDirectoryEntry;
  setupRequired: boolean;
  hidden: boolean;
  archive?: ChannelArchive;
}

export interface ChannelArchive {
  archivedAt: number;
  deleteAfter: number;
}

export interface PlatformCourses {
  courses: FeedCourse[];
  catalogAvailable: boolean;
}

export interface AccountChannelRole {
  channel: ChannelLabel;
  role: ProfileRole;
}

export interface ChannelRoleChange {
  id: string;
  at: number;
  actorUid: string;
  actorEmail: string;
  targetUid: string;
  profileId: string;
  channelName: string;
  previousRole: ChannelRole | null;
  nextRole: ChannelRole | null;
}

export interface ProfileReviewLog {
  id: string;
  at: number;
  actorUid: string;
  actorEmail: string;
  applicantUid: string;
  profileId: string;
  profileName: string;
  status: 'approved' | 'declined';
  selfReviewed: boolean;
}

export type CourseReviewLog = Omit<ProfileReviewLog, 'profileId' | 'profileName'> & {
  applicantName: string;
  requestedCourses: Array<Pick<FeedCourse, 'key' | 'name'>>;
  approvedCourseKeys: string[];
};
