import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { CAMPUS_NAMES, type Campus, type FeedCourse, type Post, type Profile, type SafetyTarget } from '../../functions/src/model';
import { FeedCourseReviews } from './FeedCourseReviews';
import { CourseDiscoveryRow } from './CourseDiscoveryRow';
import { ChannelMenu } from './ChannelMenu';
import { FeedAttendees } from './FeedAttendees';
import { FeedTeam, FeedTransferOffer } from './FeedTeam';
import { feedCall, feedError } from './client';
import { FeedIcon, PostCard, PostTile, ProfileAvatar, ProfileName, ProfileRow, ProfileSubscription, postLabel } from './FeedCards';
import { ApplyForm, ChangePasswordForm, ComposeForm, EditProfileForm, FeedMessage, LoginForm, RegisterForm, ReportPostForm, SignupForm, useFeedAction } from './FeedForms';
import { campusLabel, initialCampus } from './presentation';
import { feedAccountItems, type FeedAccountItem } from './accountMenu';
import { NativePasskeyLogin, NativePasskeySetup } from './NativePasskeys';
import { nativeFeedAccountAvailable } from './nativeFeedAccount';
import { FeedHomePager } from './FeedHomePager';
import { ChannelPhase } from './ChannelPhase';
import { FeedAccountSheet, SheetRow } from './FeedAccountSheet';
import sheetStyles from './accountSheet.module.css';
import { FeedApplicationStatus } from './FeedApplicationStatus';
import { EmailVerificationCode } from './EmailVerificationCode';
import { feedEmailCodeEnabled } from './config';
import { FeedReviews } from './FeedReviews';
import { LoadState } from './LoadState';
import { useResource } from './useResource';
import { usePosts } from './usePosts';
import { isNewCampusProfile, useCampusProfileNotice } from './useCampusProfileNotice';
import { removeFeedPushDevice, useFeedNotifications } from './useFeedNotifications';
import { useFeedSlide } from './useFeedSlide';
import { BlockedSubjects, DeleteAccountForm, PublishingRules, SubjectBlockForm, SubjectReportForm } from './CommunitySafety';
import { PostModeration } from './PostModeration';
import type { CampusFeedAccount } from './useCampusFeed';
import './feed.css';

export interface FeedNavigation {
  back(): boolean;
}
type Route =
  | { name: 'home' | 'following' }
  | { name: 'profile'; id: string }
  | { name: 'course'; course: FeedCourse }
  | { name: 'post'; id: string; courseKey?: string }
  | { name: 'compose'; post?: Post; course?: FeedCourse; profileId?: string; returnAccount?: AccountRoute[] };

type AccountRoute =
  | { name: 'menu' | 'account' | 'apply' | 'login' | 'register' | 'reviews' | 'profileList' | 'courses' }
  | { name: 'applyCourses' }
  | { name: 'archive' | 'team' | 'report'; id: string }
  | { name: 'reportSubject' | 'blockSubject'; target: SafetyTarget }
  | { name: 'deleteAccount' | 'blockedSubjects' | 'moderation' }
  | { name: 'edit'; id: string; firstRun?: boolean }
  | { name: 'attendees' | 'signup'; post: Post }
  | { name: 'enablePush'; target: { profile: Profile } | { course: FeedCourse } }
  | { name: 'notifications' | 'password' | 'verifyEmail' }
  | { name: 'offerPasskey'; confirmed?: boolean };

const ACCOUNT_ROOT: AccountRoute = { name: 'menu' };
const ACCOUNT_TITLE: Record<AccountRoute['name'], string> = {
  menu: 'Feed', account: 'Konto', apply: 'Öffentlichen Kanal beantragen', login: 'Anmelden',
  reviews: 'Kanalanträge', archive: 'Archiv', edit: 'Kanal bearbeiten', register: 'Konto erstellen', profileList: 'Meine Kanäle',
  courses: 'Meine Kurse', applyCourses: 'Kursrechte beantragen', team: 'Mitwirkung',
  attendees: 'Anmeldungen', signup: 'Zum Termin anmelden', enablePush: 'Feed-Mitteilungen', notifications: 'Feed-Mitteilungen',
  report: 'Beitrag melden', password: 'Passwort ändern', reportSubject: 'Melden', blockSubject: 'Blockieren',
  verifyEmail: 'E-Mail bestätigen', offerPasskey: 'Passkey einrichten',
  deleteAccount: 'Konto löschen', blockedSubjects: 'Blockierte Kanäle und Konten', moderation: 'Meldungen prüfen',
};

function Sentinel({ scroller, active, load }: { scroller: HTMLElement | null; active: boolean; load: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active || !scroller || !ref.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) load();
    }, { root: scroller, rootMargin: '0px 0px 160px 0px' });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [scroller, active, load]);
  return <div ref={ref} className="feed-sentinel" aria-hidden="true" />;
}

export const FeedView = forwardRef<FeedNavigation, {
  account: CampusFeedAccount; active: boolean; iosNative?: boolean; now: number; site?: string;
  primaryCourse?: FeedCourse | null; primaryCourseReady: boolean; primaryCourseError?: string; onCalendar: (start: number) => void;
  onOpenPost: (id: string) => void;
  requestedPost?: string; consumeRequestedPost: (post: undefined) => void;
  accountOpen: boolean; onAccountOpenChange: (open: boolean) => void;
}>(function FeedView({ account, active, iosNative, now, site, primaryCourse: calendarCourse, primaryCourseReady: courseReady, primaryCourseError = '', onCalendar, onOpenPost, requestedPost, consumeRequestedPost, accountOpen, onAccountOpenChange }, ref) {
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const [accountStack, setAccountStack] = useState<AccountRoute[]>([ACCOUNT_ROOT]);
  const sheetRoute = accountStack[accountStack.length - 1];
  const [mode, setMode] = useState<'feed' | 'discover'>('feed');
  const [feedScroll, setFeedScroll] = useState<HTMLDivElement | null>(null);
  const [started, setStarted] = useState(false);
  const [reload, setReload] = useState(0);
  const [noticeRevision, setNoticeRevision] = useState(0);
  const [profileRevisions, setProfileRevisions] = useState<Record<string, number>>({});
  const [message, setMessage] = useState('');
  const following = account.viewer?.follows ?? [];
  const [marked, setMarked] = useState<Record<string, { liked: boolean; likes: number }>>({});
  const [inProgress, setInProgress] = useState<Set<string>>(new Set());
  const [interactionError, setInteractionError] = useState('');
  const [sheetError, setSheetError] = useState('');
  const [discovered, setDiscovered] = useState<{ campus: Campus; list: Profile[]; after: string | null }>();
  const discoveryAction = useFeedAction();
  const route = stack[stack.length - 1];
  const accountId = account.identity?.uid;
  const homeCampus = site && Object.prototype.hasOwnProperty.call(CAMPUS_NAMES, site) ? initialCampus(site) : undefined;
  const campus = homeCampus;
  const newProfiles = useCampusProfileNotice(active && mode === 'feed', accountId, homeCampus, now, noticeRevision);
  const directory = discovered?.campus === campus ? discovered : undefined;
  const courseKey = calendarCourse?.key;
  const loadCourseName = useCallback(() => feedCall('courseDisplayName', { courseKey }), [courseKey]);
  const courseName = useResource(!!courseKey && !!accountId && active && mode === 'discover', loadCourseName, true).value;
  const primaryCourse = calendarCourse && courseName ? { ...calendarCourse, name: courseName } : calendarCourse;
  const notifications = useFeedNotifications(account.viewer, active, onOpenPost, accountId, primaryCourse === null ? null : courseKey);
  const pushEnabled = account.viewer?.push?.enabled !== false;
  const mutedProfiles = account.viewer?.push?.mutedProfiles ?? [];
  const mutedCourses = account.viewer?.push?.mutedCourses ?? [];
  const managed = account.viewer?.managedProfiles ?? [];
  const approvedCourses = account.viewer?.courses ?? [];
  const accountVerified = account.viewer?.accountVerified ?? account.identity?.verified === true;
  useEffect(() => {
    if (sheetRoute.name === 'verifyEmail' && account.identity?.verified) {
      setAccountStack([ACCOUNT_ROOT, { name: 'offerPasskey', confirmed: true }]);
    }
  }, [sheetRoute.name, account.identity?.verified]);
  const visibilityRevision = account.viewer?.visibilityRevision ?? 0;
  const readyProfiles = managed.filter(item => !item.setupRequired).map(item => item.profile);
  const setup = managed.find(entry => entry.setupRequired);
  const promptedSetup = useRef<string | null>(null);
  const feed = usePosts(started && !!account.viewer && courseReady,
    JSON.stringify([accountId, 'feed', [...following].sort(), courseKey, campus, visibilityRevision]), reload, undefined, courseKey,
    active && !requestedPost && route.name === 'home' && mode === 'feed' && !accountOpen, campus);
  const pop = () => {
    setMessage('');
    setInteractionError('');
    setStack(current => current.slice(0, -1));
    if (route.name === 'compose' && route.returnAccount) {
      setAccountStack(route.returnAccount);
      onAccountOpenChange(true);
    }
  };
  const pageSlide = useFeedSlide(active, stack.length > 1 && !accountOpen ? pop : undefined);
  const popAccount = () => {
    setSheetError('');
    setAccountStack(current => current.slice(0, -1));
  };
  const accountSlide = useFeedSlide(active && accountOpen, accountStack.length > 1 ? popAccount : undefined);
  const closeAccount = () => {
    onAccountOpenChange(false);
    setAccountStack([ACCOUNT_ROOT]);
    setSheetError('');
  };
  const openAccount = (view: AccountRoute) => {
    const push = () => {
      setSheetError('');
      setAccountStack(current => (view.name === 'signup' || view.name === 'enablePush') ? [view] : [...current, view]);
      onAccountOpenChange(true);
    };
    if (accountOpen) accountSlide.go(-1, push);
    else push();
  };
  const open = (view: Route) => {
    pageSlide.go(-1, () => {
      setMessage('');
      setInteractionError('');
      setStack(current => [...current, view]);
    });
  };
  const openPublisher = (view: Extract<Route, { name: 'profile' | 'course' }>) => {
    closeAccount();
    if (view.name === 'profile' && route.name === 'profile' && route.id === view.id) return;
    if (view.name === 'course' && route.name === 'course' && route.course.key === view.course.key) return;
    open(view);
  };
  const openComposer = (item?: Post, course?: FeedCourse, profileId?: string) => {
    const returnAccount = accountOpen ? accountStack : undefined;
    closeAccount();
    open({ name: 'compose', post: item, course, profileId, returnAccount });
  };
  const goBack = () => {
    if (accountOpen) {
      if (accountStack.length > 1) accountSlide.go(1, popAccount);
      else closeAccount();
      return true;
    }
    if (stack.length <= 1) return false;
    pageSlide.go(1, pop);
    return true;
  };
  const showProfile = (id: string, text = '') => {
    setMessage(text);
    setStack([{ name: 'home' }, { name: 'profile', id }]);
  };
  const selectAccount = (id: FeedAccountItem['id']) => {
    openAccount({ name: id });
  };

  useImperativeHandle(ref, () => ({ back: goBack }));

  useEffect(() => {
    if (!active || !requestedPost) return;
    setMessage('');
    setStack([{ name: 'home' }, { name: 'post', id: requestedPost }]);
    onAccountOpenChange(false);
    consumeRequestedPost(undefined);
  }, [active, requestedPost, consumeRequestedPost, onAccountOpenChange]);

  useEffect(() => {
    if (!accountOpen) {
      setAccountStack([ACCOUNT_ROOT]);
      setSheetError('');
    }
  }, [accountOpen]);
  useEffect(() => {
    if (!active || !setup || promptedSetup.current === setup.profile.id) return;
    promptedSetup.current = setup.profile.id;
    setAccountStack([ACCOUNT_ROOT, { name: 'edit', firstRun: true, id: setup.profile.id }]);
    onAccountOpenChange(true);
  }, [active, setup, onAccountOpenChange]);

  useEffect(() => {
    if (!active || !account.initialized || started) return;
    setStarted(true);
    if (!account.identity) void account.refresh(true);
  }, [active, account.initialized, account.identity, account.refresh, started]);
  useEffect(() => { setMarked({}); }, [accountId]);
  const loadDiscovery = useCallback(async (after: string | null) => {
    if (!campus) return undefined;
    const result = await feedCall('profiles', { campus, after, includeRecent: !after });
    return { campus, list: mergeDirectoryProfiles(result.recent ?? [], result.list), after: result.after };
  }, [campus]);
  useEffect(() => {
    if (!active || mode !== 'discover' || !accountId || !campus) return;
    let current = true;
    setDiscovered(undefined);
    discoveryAction.setError('');
    void loadDiscovery(null).then(result => { if (current) setDiscovered(result); }, cause => { if (current) discoveryAction.setError(feedError(cause)); });
    return () => { current = false; };
  }, [active, mode, accountId, campus, loadDiscovery, visibilityRevision]);

  async function interact(key: string, task: () => Promise<void>, onError: (message: string) => void = setInteractionError) {
    if (inProgress.has(key)) return;
    setInProgress(current => new Set(current).add(key));
    onError('');
    try { await task(); } catch (cause) { onError(feedError(cause)); }
    finally { setInProgress(current => { const next = new Set(current); next.delete(key); return next; }); }
  }

  const changeFollow = (id: string, onError?: (message: string) => void) => void interact('follow:' + id, async () => {
    const follow = !following.includes(id);
    await account.changeFollow(id, follow);
    if (follow && pushEnabled) void notifications.request();
  }, onError);
  const toggleBell = (entry: Profile, onError?: (message: string) => void) => {
    if (!pushEnabled) { openAccount({ name: 'enablePush', target: { profile: entry } }); return; }
    void interact('push:' + entry.id, async () => {
      const enabled = mutedProfiles.includes(entry.id);
      await account.changePush(enabled, entry.id);
      if (enabled) void notifications.request();
    }, onError);
  };
  const toggleCourseBell = (course: FeedCourse) => {
    if (!pushEnabled) { openAccount({ name: 'enablePush', target: { course } }); return; }
    void interact('push-course:' + course.key, async () => {
      const enabled = mutedCourses.includes(course.key);
      await account.changeCoursePush(course.key, enabled);
      if (enabled) void notifications.request();
    });
  };
  const pushSettings = () => <FeedPushSettings account={account} request={notifications.request} problem={notifications.problem} />;
  const registeredIds = useMemo(() => new Set(account.registrations.map(item => item.id)), [account.registrations]);
  const archivePost = (item: Post, activeArchive: boolean) => void interact('archive:' + item.id, async () => {
    await feedCall('archive', { id: item.id, active: activeArchive });
    setReload(value => value + 1);
    const message = activeArchive ? 'Beitrag archiviert' : 'Beitrag wiederhergestellt';
    if (item.course) {
      const coursePage = stack.map(entry => entry.name).lastIndexOf('course');
      setStack(coursePage >= 0 ? stack.slice(0, coursePage + 1) : [{ name: 'home' }]);
      setMessage(message);
    }
    else showProfile(item.author.id, message);
  });

  const card = (item: Post, detail = false) => {
    const value = { ...item, ...marked[item.id] };
    const editable = item.canManage ?? item.author.id === accountId;
    return <PostCard key={item.id} post={value} own={editable} registered={registeredIds.has(item.id)} collapseText={!detail}
      onProfile={item.course ? undefined : () => open({ name: 'profile', id: item.author.id })}
      likeBusy={inProgress.has('like:' + item.id)}
      onLike={active => void interact('like:' + item.id, async () => {
        const likes = await feedCall('like', { id: item.id, active });
        setMarked(current => ({ ...current, [item.id]: { liked: active, likes } }));
      })}
      onRegister={() => openAccount({ name: 'signup', post: item })}
      onCalendar={() => item.event && onCalendar(item.event.startsAt)}
      onAttendees={() => openAccount({ name: 'attendees', post: item })}
      onReport={!editable && !item.archived ? () => openAccount({ name: 'report', id: item.id }) : undefined}
      onReportAuthor={!editable && !item.archived && !item.author.platform ? () => openAccount({ name: 'reportSubject', target: { kind: 'author', id: item.id } }) : undefined}
      onBlockAuthor={!editable && !item.archived && !item.author.platform ? () => openAccount({ name: 'blockSubject', target: { kind: 'author', id: item.id } }) : undefined}
      onEdit={detail && editable ? () => openComposer(item) : undefined}
      onArchive={detail && editable ? () => archivePost(item, true) : undefined} />;
  };
  const subscription = (entry: Profile) => <ProfileSubscription profile={entry}
    followed={following.includes(entry.id)} busy={inProgress.has('follow:' + entry.id)}
    bellActive={pushEnabled && !mutedProfiles.includes(entry.id)} bellBusy={inProgress.has('push:' + entry.id)}
    onFollow={() => changeFollow(entry.id)}
    onBell={() => toggleBell(entry)} />;
  const row = (entry: Profile, options?: { recent?: boolean; showCampus?: boolean }) => <ProfileRow key={entry.id} profile={entry} {...options}
    onOpen={() => open({ name: 'profile', id: entry.id })} subscription={subscription(entry)} />;

  const profilePane = (data: Profile, posts: ReturnType<typeof usePosts>, scroller: HTMLDivElement | null, shown: boolean) => {
    const channel = managed.find(item => item.profile.id === data.id);
    const role = channel?.role;
    const mayManage = role === 'owner' || role === 'manager';
    return <>
    <div className="feed-profile">
      <div className="feed-profile-top"><ProfileAvatar name={data.name} photo={data.avatar} />
        <h3 className="feed-name"><ProfileName profile={data} /></h3>
        {mayManage
          ? <button className="feed-button" type="button" onClick={() => openAccount({ name: 'edit', id: data.id })}>Bearbeiten</button>
          : subscription(data)}
      </div>
      {data.handle && <small>@{data.handle}</small>}
      {mayManage && subscription(data)}
      {data.bio && <p>{data.bio}</p>}
      {data.website && <a href={data.website} target="_blank" rel="noopener noreferrer"><FeedIcon kind="link" />{new URL(data.website).hostname}</a>}
      <small><FeedIcon kind="pin" />{campusLabel(data.campuses)}</small>
    </div>
    <div className="feed-profile-tools"><h3><FeedIcon kind="grid" />Beiträge</h3>
      <div className="feed-actions">
        {role && !channel?.setupRequired && <button type="button" className="feed-icon feed-channel-tool"
          aria-label="Beitrag für diesen Kanal erstellen" onClick={() => openComposer(undefined, undefined, data.id)}><FeedIcon kind="plus" /></button>}
        <ChannelMenu active={shown} options={[
          ...(role ? [{ label: 'Archiv öffnen', select: () => openAccount({ name: 'archive', id: data.id }) }] : []),
          ...(!data.platform || (mayManage && account.viewer?.canReview) ? [{ label: mayManage ? 'Mitglieder verwalten' : role ? 'Meine Mitwirkung' : 'Mitwirkung beantragen',
            select: () => openAccount({ name: 'team', id: data.id }) }] : []),
          ...(role !== 'owner' ? [
            { label: 'Kanal melden', select: () => openAccount({ name: 'reportSubject', target: { kind: 'channel', id: data.id } }) },
            { label: 'Kanal blockieren', select: () => openAccount({ name: 'blockSubject', target: { kind: 'channel', id: data.id } }) },
          ] : []),
        ]} />
      </div>
    </div>
    <PublisherGrid posts={posts} scroller={scroller} shown={shown} onOpen={id => open({ name: 'post', id })} />
  </>;
  };

  const renderHome = (shown: boolean) => {
    const loading = <LoadState loading={!account.error} error={account.error} retry={() => void account.refresh(true)} />;
    const rows = (regional: boolean) => directory?.list.filter(entry =>
      (entry.campuses !== 'all' && entry.campuses.length === 1) === regional)
      .sort((a, b) => (isNewCampusProfile(b.newAt, now) ? b.newAt! : 0) - (isNewCampusProfile(a.newAt, now) ? a.newAt! : 0))
      .map(entry => row(entry, { recent: isNewCampusProfile(entry.newAt, now), showCampus: !regional }));
    return <FeedHomePager mode={mode} onChange={setMode} feedRef={setFeedScroll} iosNative={iosNative && shown}
        notice={<>
          {mode === 'feed' && newProfiles.visible && homeCampus && <div className="feed-discovery-notice">
            <button className="feed-discovery-link" type="button" onClick={() => {
              newProfiles.dismiss();
              setMode('discover');
            }}><FeedIcon kind="person" />Es gibt neue Kanäle an deinem Standort!</button>
            <button className="feed-icon" type="button" aria-label="Hinweis auf neue Kanäle schließen" onClick={newProfiles.dismiss}>
              <FeedIcon kind="close" />
            </button>
          </div>}
          <FeedMessage text={message} /><FeedMessage text={interactionError || primaryCourseError} error />
        </>}
        feed={account.viewer ? <>
            <div className="feed-summary"><span>Neueste zuerst</span><button type="button" className="feed-button" onClick={() => open({ name: 'following' })}>{following.length} {following.length === 1 ? 'Kanal' : 'Kanäle'}</button></div>
            {feed.items.map(item => card(item))}
            {feed.pending && <p role="status" className="feed-muted feed-loading">Beiträge werden geladen …</p>}
            {feed.error && <LoadState loading={false} error={feed.error} retry={feed.retry} />}
            {!feed.items.length && !feed.pending && !feed.error && !feed.more && <div className="feed-panel">
              <h3>Dein Feed ist noch leer</h3><p>Folge Kanälen, die dich interessieren.</p>
              <button className="feed-button feed-primary" type="button" onClick={() => setMode('discover')}>Kanäle entdecken</button>
            </div>}
            <Sentinel scroller={feedScroll} active={shown && mode === 'feed' && feed.more && !feed.pending && !feed.error} load={feed.load} />
        </> : loading}
        discover={account.viewer ? campus ? <>
            {primaryCourse && <CourseDiscoveryRow course={primaryCourse}
              open={() => open({ name: 'course', course: primaryCourse })}
              bellActive={pushEnabled && !mutedCourses.includes(primaryCourse.key)}
              busy={inProgress.has('push-course:' + primaryCourse.key)}
              toggleBell={() => toggleCourseBell(primaryCourse)} />}
            <p className="feed-campus-heading"><FeedIcon kind="pin" />{CAMPUS_NAMES[campus]}</p>
            <LoadState loading={!directory} error={discoveryAction.error} retry={() => void discoveryAction.perform(async () => {
              setDiscovered(await loadDiscovery(null));
            })}>
              {directory && <>
                <h3>Am Campus</h3>
                <div className="feed-panel feed-directory">{rows(true)}</div>
                {directory.list.some(entry => entry.campuses === 'all' || entry.campuses.length > 1) && <>
                  <h3>Standortübergreifend</h3>
                  <div className="feed-panel feed-directory">{rows(false)}</div>
                </>}
                {directory.after && <button type="button" className="feed-button" disabled={discoveryAction.busy} onClick={() => void discoveryAction.perform(async () => {
                  const next = await loadDiscovery(directory.after);
                  setDiscovered(current => next && current?.campus === next.campus && current.after === directory.after
                    ? { ...next, list: mergeDirectoryProfiles(current.list, next.list) } : current);
                })}>Weitere Kanäle</button>}
              </>}
            </LoadState>
        </> : <p className="feed-muted">Wähle in den Kalendereinstellungen deinen Standort, um Kanäle zu entdecken.</p> : loading} />;
  };

  const renderProfile = (id: string, scroller: HTMLDivElement | null, shown: boolean) =>
    <FeedResource action="profile" id={id} accountId={accountId} revision={profileRevisions[id]} shown={shown}>
      {data => <PublisherPosts target={{ profileId: id }} accountId={accountId} reload={reload} visibilityRevision={visibilityRevision} active={shown}>
        {posts => profilePane(data, posts, scroller, shown)}
      </PublisherPosts>}
    </FeedResource>;

  const renderPage = (view: Route, scroller: HTMLDivElement | null, shown: boolean, formId: string): ReactNode => {
    if (view.name === 'home') return renderHome(shown);
    if (!account.viewer) return <LoadState loading={!account.error} error={account.error} retry={() => void account.refresh(true)} />;
    switch (view.name) {
      case 'following':
        return <FeedResource action="following" accountId={accountId} shown={shown}>
          {profiles => <div className="feed-panel feed-directory">{profiles.length ? profiles.map(profile => row(profile)) : <p>Du folgst gerade keinem Kanal.</p>}</div>}
        </FeedResource>;
      case 'profile':
        return renderProfile(view.id, scroller, shown);
      case 'course':
        return <PublisherPosts target={{ courseKey: view.course.key }} accountId={accountId} reload={reload} visibilityRevision={visibilityRevision} active={shown}>
          {posts => <CourseProfile course={view.course} posts={posts} scroller={scroller} shown={shown}
            onPost={approvedCourses.some(course => course.key === view.course.key) ? () => openComposer(undefined, view.course) : undefined}
            onOpen={id => open({ name: 'post', id, courseKey: view.course.key })} />}
        </PublisherPosts>;
      case 'post':
        return <FeedResource action="post" id={view.id} accountId={accountId} courseKey={view.courseKey ?? courseKey} shown={shown && (!!view.courseKey || courseReady)}>
          {item => card(item, true)}
        </FeedResource>;
      case 'compose': {
        const course = view.course ?? view.post?.course ?? undefined;
        const publishers = view.profileId ? readyProfiles.filter(entry => entry.id === view.profileId) : readyProfiles;
        return course || publishers.length > 0 ? <PublishingRules accepted={account.viewer.rulesAccepted} refresh={account.refresh}><ComposeForm formId={formId} profiles={publishers} course={course} approvedCourses={approvedCourses}
          authorName={account.viewer.courseAuthorName ?? account.viewer.courseApplication?.name} existing={view.post} onDone={id => {
            setReload(value => value + 1);
            const notice = view.post ? 'Änderungen gespeichert' : 'Beitrag veröffentlicht';
            if (id) showProfile(id, notice);
            else if (course) {
              const coursePage = stack.map(entry => entry.name).lastIndexOf('course');
              setStack(coursePage >= 0 ? stack.slice(0, coursePage + 1) : [{ name: 'home' }, { name: 'course', course }]);
              setMessage(notice);
            }
          }} /></PublishingRules> : <p className="feed-muted">Für Beiträge ist ein freigeschalteter Kanal oder eine Kursfreigabe erforderlich.</p>;
      }
    }
  };

  const renderAccount = (view: AccountRoute, shown: boolean): ReactNode => {
    switch (view.name) {
      case 'menu':
        return <div className={sheetStyles.menu}>{feedAccountItems(account).map(item =>
          <SheetRow key={item.id} icon={<FeedIcon kind={item.icon} />} title={item.title} onClick={() => selectAccount(item.id)} />
        )}<SheetRow icon={<FeedIcon kind="link" />} title="Webportal öffnen" href="https://dhbw-planner.web.app/" /></div>;
      case 'account':
        return <AccountPanel account={account} open={openAccount} pushSettings={pushSettings()} onLogout={() => {
          setAccountStack([ACCOUNT_ROOT]);
        }} />;
      case 'notifications':
        return pushSettings();
      case 'enablePush':
        return <div className="feed-form">
          <p>Feed-Mitteilungen sind aus. Möchtest du sie einschalten und Mitteilungen von {'profile' in view.target ? view.target.profile.name : view.target.course.name} bekommen?</p>
          <div className="feed-actions">
            <button type="button" className="feed-button" onClick={closeAccount}>Abbrechen</button>
            <button type="button" className="feed-button feed-primary" disabled={inProgress.has('enablePush')} onClick={() => {
              void interact('enablePush', async () => {
                const target = view.target;
                if ('profile' in target) await account.changePush(true, target.profile.id, true, courseKey);
                else await account.changeCoursePush(target.course.key, true, true);
                closeAccount();
                void notifications.request();
              }, setSheetError);
            }}>Aktivieren</button>
          </div>
        </div>;
      case 'login':
        return <div className="feed-form">
          {nativeFeedAccountAvailable && <NativePasskeyLogin onDone={async () => {
            await account.refresh();
            setAccountStack([ACCOUNT_ROOT]);
          }} />}
          <LoginForm account={account} onDone={() => setAccountStack([ACCOUNT_ROOT])} />
        </div>;
      case 'register':
        return <RegisterForm account={account} onDone={() =>
          setAccountStack([ACCOUNT_ROOT, { name: feedEmailCodeEnabled ? 'verifyEmail' : 'account' }])} />;
      case 'verifyEmail':
        return account.identity && !account.identity.anonymous ? <EmailVerificationCode key={account.identity.uid} account={account}
            onVerified={() => setAccountStack([ACCOUNT_ROOT, { name: 'offerPasskey', confirmed: true }])} />
            : <p role="status">Konto wird geladen …</p>;
      case 'offerPasskey':
        return <NativePasskeySetup confirmed={!!view.confirmed}
          onDone={() => view.confirmed ? setAccountStack([ACCOUNT_ROOT]) : popAccount()} />;
      case 'password':
        return account.identity && !account.identity.anonymous && <ChangePasswordForm key={account.identity.uid} />;
      case 'profileList':
        return <>
          <button type="button" className="feed-button feed-primary" onClick={() => openAccount({ name: 'apply' })}>Öffentlichen Kanal beantragen</button>
          {managed.length ? <ul className={sheetStyles.list}>{managed.map(entry => <li key={entry.profile.id}>
            <SheetRow icon={<ProfileAvatar name={entry.profile.name} photo={entry.profile.avatar} />} title={<>{entry.profile.name}<ChannelPhase phase={entry.profile.phase} /></>}
              subtitle={entry.setupRequired ? 'Einrichtung offen' : entry.profile.handle ? '@' + entry.profile.handle : campusLabel(entry.profile.campuses)}
              onClick={() => entry.setupRequired ? openAccount({ name: 'edit', id: entry.profile.id, firstRun: true })
                : openPublisher({ name: 'profile', id: entry.profile.id })} />
          </li>)}</ul> : <p className="feed-muted">Du hast noch keinen freigeschalteten Kanal.</p>}
          {account.viewer?.transfers?.map(transfer => <FeedTransferOffer key={transfer.profileId} transfer={transfer} onChanged={() => void account.refresh()} />)}
        </>;
      case 'courses':
        return <>
          <button type="button" className="feed-button feed-primary" onClick={() => openAccount({ name: 'applyCourses' })}>Kursrechte beantragen</button>
          {approvedCourses.length ? <ul className={sheetStyles.list}>{approvedCourses.map(course => <li key={course.key}>
            <SheetRow icon={<FeedIcon kind="calendar" />} title={course.name} subtitle={`${course.degree} · ${CAMPUS_NAMES[course.site]}`}
              onClick={() => openPublisher({ name: 'course', course })} />
          </li>)}</ul> : <p className="feed-muted">Für dein Konto sind noch keine Kursrechte freigeschaltet.</p>}
        </>;
      case 'team':
        return <>
          <FeedTeam key={view.id} profileId={view.id} verified={accountVerified}
            platform={managed.some(entry => entry.profile.id === view.id && entry.profile.platform)} onChanged={() => void account.refresh()} />
          {account.viewer?.canReview && <p className="feed-muted">Kanal-ID für die Plattformverwaltung <code>{view.id}</code></p>}
        </>;
      case 'apply':
      case 'applyCourses':
        return !accountVerified ? <FeedApplicationStatus account={account} openCoursesOnly formal={view.name === 'applyCourses'} />
          : <ApplyForm account={account} initial={campus} mode={view.name === 'applyCourses' ? 'courses' : 'profile'} onDone={() => {
          setAccountStack([ACCOUNT_ROOT, { name: 'account' }]);
        }} />;
      case 'edit':
        return <FeedResource action="profile" id={view.id} accountId={accountId} revision={profileRevisions[view.id]} shown={shown}>
          {data => <EditProfileForm profile={data} firstRun={view.firstRun} onDone={saved => {
            setProfileRevisions(current => ({ ...current, [view.id]: (current[view.id] ?? 0) + 1 }));
            if (view.firstRun) setNoticeRevision(value => value + 1);
            setDiscovered(current => current && {
              ...current, list: current.list.map(entry => entry.id === saved.id ? { ...saved, newAt: entry.newAt } : entry),
            });
            void account.refresh();
            closeAccount();
            const notice = view.firstRun ? 'Dein Kanal ist bereit' : 'Kanal gespeichert';
            if (route.name !== 'profile' || route.id !== view.id) showProfile(view.id, notice);
            else setMessage(notice);
          }} />}
        </FeedResource>;
      case 'signup': {
        const item = view.post;
        return <SignupForm post={item} registered={registeredIds.has(item.id)} onDone={() => {
          if (item.event) account.recordRegistration({ id: item.id, title: item.title, profile: item.author.name,
            startsAt: item.event.startsAt, endsAt: item.event.endsAt, place: item.event.place });
          setReload(value => value + 1);
        }} onCalendar={() => item.event && onCalendar(item.event.startsAt)} />;
      }
      case 'attendees':
        return <FeedAttendees key={view.post.id} post={view.post} />;
      case 'reportSubject':
      case 'blockSubject': {
        if (!accountVerified) return <div className="feed-form">
          <p>Für diese Aktion brauchst du ein Konto mit bestätigter E-Mail-Adresse.</p>
          {!account.identity || account.identity.anonymous
            ? <button type="button" className="feed-button feed-primary" onClick={() => openAccount({ name: 'login' })}>Anmelden</button>
            : <FeedApplicationStatus account={account} />}
        </div>;
        if (view.name === 'reportSubject') return <SubjectReportForm target={view.target} onDone={() => {
          closeAccount(); setStack([{ name: 'home' }]); setMode('feed'); setMessage('Meldung gesendet.');
        }} />;
        return <SubjectBlockForm target={view.target} onCancel={goBack} onDone={() => {
          setDiscovered(undefined); setStack([{ name: 'home' }]); closeAccount();
          setMode('feed'); setMessage('Blockierung gespeichert.');
          void account.refresh();
        }} />;
      }
      case 'blockedSubjects':
        return accountVerified ? <BlockedSubjects onChanged={() => { void account.refresh(); }} /> : null;
      case 'deleteAccount':
        return account.identity && !account.identity.anonymous ? <DeleteAccountForm uid={account.identity.uid} onDone={() => {
          setStack([{ name: 'home' }]); closeAccount(); setMode('feed'); setMessage('Kontolöschung gestartet.');
          void account.refresh(true);
        }} /> : null;
      case 'moderation':
        return account.viewer?.canReview ? <PostModeration /> : null;
      case 'report':
        return accountVerified ? <ReportPostForm key={view.id} id={view.id} onDone={({ duplicate, hidden }) => {
          closeAccount();
          setStack([{ name: 'home' }]);
          if (hidden) setReload(value => value + 1);
          setMessage(duplicate ? 'Du hast diesen Beitrag bereits gemeldet.' : 'Beitrag gemeldet.');
        }} /> : <div className="feed-form">
          <p>Zum Melden brauchst du ein Konto mit bestätigter E-Mail-Adresse.</p>
          {account.identity?.anonymous
            ? <button type="button" className="feed-button feed-primary" onClick={() => openAccount({ name: 'login' })}>Anmelden</button>
            : <FeedApplicationStatus account={account} />}
        </div>;
      case 'archive':
        return <FeedResource action="archived" id={view.id} accountId={accountId} revision={reload} shown={shown}>
          {items => <>
            {!items.length && <p className="feed-muted">Hier erscheinen archivierte Beiträge.</p>}
            {items.map(item => <div key={item.id} className="feed-panel"><h3>{postLabel(item)}</h3>
              {item.event && <button className="feed-button" type="button" onClick={() => openAccount({ name: 'attendees', post: item })}>Anmeldungen ansehen</button>}
              <button className="feed-button" type="button" disabled={inProgress.has('archive:' + item.id)} onClick={() => {
                closeAccount();
                archivePost(item, false);
              }}>Wiederherstellen</button></div>)}
          </>}
        </FeedResource>;
      case 'reviews':
        return account.viewer?.canReview ? <><FeedReviews /><h3>Kursanträge</h3>
          <FeedCourseReviews reviewerId={account.identity?.uid} onReviewed={own => { if (own) void account.refresh(); }} /></> : null;
    }
  };

  const pages = accountStack.map((view, index) => ({
    key: routeKey(view, index),
    title: view.name === 'edit' && view.firstRun ? 'Kanal einrichten' : ACCOUNT_TITLE[view.name],
    render: () => <>
      {index === accountStack.length - 1 && <FeedMessage text={sheetError} error />}
      {renderAccount(view, active && accountOpen && index === accountStack.length - 1)}
    </>,
  }));

  return <section className="campus-feed">
    <div className="feed-transition" data-feed-subpage={stack.length > 1 ? '' : undefined} ref={pageSlide.ref}>
      {stack.map((view, index) => {
        const layer = index === stack.length - 1 ? 'active' : index === stack.length - 2 ? 'previous' : 'hidden';
        const shown = active && !accountOpen && layer === 'active';
        return <FeedPage key={routeKey(view, index)} view={view} layer={layer} back={goBack}
          canCompose={account.viewer?.rulesAccepted === true && ((view.name === 'compose' && !!(view.course ?? view.post?.course)) || readyProfiles.length > 0)}
          message={layer === 'active' ? message : ''} error={layer === 'active' ? interactionError : ''}
          render={(scroller, formId) => renderPage(view, scroller, shown, formId)} />;
      })}
    </div>
    {active && accountOpen && <FeedAccountSheet pages={pages}
      dismiss={closeAccount} dismissLabel={sheetRoute.name === 'signup' ? 'Anmeldung schließen' : undefined}
      back={accountStack.length > 1 ? goBack : undefined} slideRef={accountSlide.ref} />}
  </section>;
});

function mergeDirectoryProfiles(first: Profile[], second: Profile[]) {
  return [...new Map([...first, ...second].map(profile => [profile.id, profile])).values()];
}

function routeKey(view: Route | AccountRoute, depth: number) {
  const id = 'id' in view ? view.id : 'post' in view ? view.post?.id : undefined;
  return depth + ':' + view.name + ':' + (id ?? ('course' in view ? view.course?.key : '') ?? '');
}

function FeedPage({ view, layer, canCompose, back, message, error, render }: {
  view: Route; layer: 'active' | 'previous' | 'hidden';
  canCompose: boolean; back: () => void; message: string; error: string;
  render: (scroller: HTMLDivElement | null, formId: string) => ReactNode;
}) {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const formId = useId();
  const headline = view.name === 'profile' ? 'Kanal' : view.name === 'course' ? 'Kurs' : view.name === 'post' ? 'Beitrag'
    : view.name === 'following' ? 'Gefolgte Kanäle'
      : view.name === 'compose' && view.post ? 'Beitrag bearbeiten' : 'Neuer Beitrag';
  return <div className="feed-transition-pane feed-page" data-feed-layer={layer} aria-hidden={layer !== 'active'}
    ref={node => { if (node) node.inert = layer !== 'active'; }}>
    {view.name === 'home' ? render(null, formId) : <>
      <div className="feed-bar">
        <button type="button" className="feed-icon" aria-label="Zurück" onClick={back}><FeedIcon kind="back" /></button><h2>{headline}</h2>
        {view.name === 'compose' && canCompose && <button className="feed-button feed-primary" type="submit" form={formId}
          aria-label={view.post ? 'Änderungen speichern' : 'Beitrag veröffentlichen'}>{view.post ? 'Speichern' : 'Posten'}</button>}
      </div>
      <div className={view.name === 'profile' || view.name === 'course' ? 'feed-view feed-view-profile' : 'feed-view'} ref={setScroller}>
        <FeedMessage text={message} /><FeedMessage text={error} error />
        {render(scroller, formId)}
      </div>
    </>}
  </div>;
}

type FeedResourceValues = { following: Profile[]; profile: Profile; post: Post; archived: Post[] };

function FeedResource<K extends keyof FeedResourceValues>({ action, accountId, id, courseKey, revision, shown, children }: {
  action: K; accountId?: string; id?: string; courseKey?: string; revision?: number; shown: boolean;
  children: (value: FeedResourceValues[K]) => ReactNode;
}) {
  const read = useMemo(() => () => feedCall(action, {
    ...(id && (action === 'archived' ? { profileId: id } : { id })),
    courseKey,
  }), [action, id, courseKey, accountId, revision]);
  const resource = useResource(!!accountId && shown, read, true);
  return <LoadState loading={!resource.value} error={resource.error} retry={resource.retry}>
    {resource.value && children(resource.value)}
  </LoadState>;
}

function PublisherPosts({ target, accountId, reload, visibilityRevision, active, children }: {
  target: { profileId: string; courseKey?: never } | { courseKey: string; profileId?: never };
  accountId?: string; reload: number; visibilityRevision: number; active: boolean;
  children: (value: ReturnType<typeof usePosts>) => ReactNode;
}) {
  const revision = useRef(reload);
  if (active) revision.current = reload;
  const { profileId, courseKey } = target;
  const posts = usePosts(!!accountId, JSON.stringify([accountId, courseKey ? 'course' : 'profile', courseKey ?? profileId, visibilityRevision]),
    revision.current, profileId, courseKey, active, undefined, courseKey ? true : undefined);
  return <>{children(posts)}</>;
}

function CourseProfile({ course, posts, scroller, shown, onPost, onOpen }: {
  course: FeedCourse; posts: ReturnType<typeof usePosts>; scroller: HTMLDivElement | null;
  shown: boolean; onPost?: () => void; onOpen: (id: string) => void;
}) {
  return <>
    <div className="feed-profile">
      <div className="feed-profile-top">
        <span className="feed-avatar"><FeedIcon kind="calendar" /></span>
        <div><h3 className="feed-name">{course.name}</h3><small>{course.degree}</small></div>
      </div>
      <small><FeedIcon kind="pin" />{CAMPUS_NAMES[course.site]}</small>
    </div>
    <div className="feed-profile-tools">
      <h3><FeedIcon kind="grid" />Beiträge</h3>
      {onPost && <button className="feed-icon feed-channel-tool" type="button" aria-label="Beitrag für diesen Kurs erstellen" onClick={onPost}>
        <FeedIcon kind="plus" />
      </button>}
    </div>
    <PublisherGrid posts={posts} scroller={scroller} shown={shown} onOpen={onOpen} />
  </>;
}

function PublisherGrid({ posts, scroller, shown, onOpen }: {
  posts: ReturnType<typeof usePosts>; scroller: HTMLDivElement | null; shown: boolean; onOpen: (id: string) => void;
}) {
  return <>
    {posts.items.length > 0 && <div className="feed-grid feed-profile-grid">{posts.items.map(item => <PostTile key={item.id} post={item}
      onOpen={() => onOpen(item.id)} />)}</div>}
    {posts.pending && !posts.items.length && <p role="status" className="feed-muted">Beiträge werden geladen …</p>}
    {posts.error && <LoadState loading={false} error={posts.error} retry={posts.retry} />}
    {!posts.items.length && !posts.pending && !posts.error && !posts.more && <p className="feed-muted">Hier gibt es noch keine Beiträge.</p>}
    <Sentinel scroller={scroller} active={shown && posts.more && !posts.pending && !posts.error} load={posts.load} />
  </>;
}

function AccountPanel({ account, open, onLogout, pushSettings }: {
  account: CampusFeedAccount; open: (route: AccountRoute) => void; onLogout: () => void; pushSettings: ReactNode;
}) {
  const action = useFeedAction();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const application = account.viewer?.application;
  const signedIn = !!account.identity && !account.identity.anonymous;
  return <div className={sheetStyles.account}>
    <div className={sheetStyles.pushPanel}>{pushSettings}</div>
    {signedIn && <div className={sheetStyles.list}>
      <SheetRow title={account.identity?.email ?? 'E-Mail-Adresse'} />
      <SheetRow title="Passwort ändern" onClick={() => open({ name: 'password' })} />
      {account.identity?.verified && nativeFeedAccountAvailable && <SheetRow title="Passkey einrichten" onClick={() => open({ name: 'offerPasskey' })} />}
      {account.viewer?.accountVerified && <SheetRow title="Blockierte Kanäle und Konten" onClick={() => open({ name: 'blockedSubjects' })} />}
    </div>}
    <div className={sheetStyles.requestStatus}><FeedApplicationStatus account={account} openCoursesOnly
      onVerified={() => open({ name: 'offerPasskey', confirmed: true })} /></div>
    {application?.status === 'declined' && <button type="button" className="feed-button" onClick={() => open({ name: 'apply' })}>Erneut beantragen</button>}
    {account.viewer?.canReview && <button type="button" className="feed-button" onClick={() => open({ name: 'reviews' })}>Kanalanträge prüfen</button>}
    {account.viewer?.canReview && <button type="button" className="feed-button" onClick={() => open({ name: 'moderation' })}>Meldungen prüfen</button>}
    {signedIn && <div className="feed-account-footer">{confirmLogout ? <>
      <p>Vom Feed abmelden?</p>
      <div className="feed-actions">
        <button type="button" className="feed-button" disabled={action.busy} onClick={() => setConfirmLogout(false)}>Abbrechen</button>
        <button type="button" className="feed-button feed-primary" disabled={action.busy} onClick={() => void action.perform(async () => {
          await removeFeedPushDevice(account.identity?.uid).catch(() => {});
          await (await import('./firebase')).accountLogout();
          await account.refresh(true);
          onLogout();
        })}>Abmelden</button>
      </div>
    </> : <div className="feed-actions">
      <button type="button" className="feed-button" onClick={() => setConfirmLogout(true)}>Abmelden</button>
      <button type="button" className="feed-button feed-danger" onClick={() => open({ name: 'deleteAccount' })}>Konto löschen</button>
    </div>}</div>}
    <FeedMessage text={action.error || account.error} error />
  </div>;
}

function FeedPushSettings({ account, request, problem }: {
  account: CampusFeedAccount; request: () => Promise<void>; problem: string;
}) {
  const action = useFeedAction();
  const enabled = account.viewer?.push?.enabled !== false;
  return <div className="feed-form">
    <label className="feed-switch-row">
      <span>Feed-Mitteilungen</span>
      <input className="feed-switch" type="checkbox" role="switch" checked={enabled}
        disabled={action.busy || !account.viewer} onChange={event => {
          const next = event.target.checked;
          void action.perform(async () => {
            await account.changePush(next);
            if (next) await request();
          });
        }} />
    </label>
    {enabled && problem && <p className="feed-muted">{problem}</p>}
    <FeedMessage text={action.error} error />
  </div>;
}

