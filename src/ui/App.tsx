import { lazy, Suspense } from 'react';
import { useAppReview } from '../review/useAppReview';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { applyTheme, isThemeMode, readThemeHint, systemTheme, type ResolvedTheme } from '../lib/theme';
import { useBackButton } from './useBackButton';
import { resolveBackAction, type CalendarView, type DualisPage, type Section } from './backNavigation';
import { useSchedule } from './useSchedule';
import { useViewedSchedule } from './useViewedSchedule';
import { CourseProfiles } from './CourseProfiles';
import { addCourseProfile, makePrimaryProfile, profileFromSettings, removeCourseProfile, saveCourseProfileModules, settingsForProfile, withCourseProfiles } from '../store/courseProfiles';
import type { AppSettings } from '../store/preferences';
import { useCurrentTime } from './useCurrentTime';
import { useMensa } from './useMensa';
import { useDualis } from './useDualis';
import { useDualisProtection } from './useDualisProtection';
import { useWhatsNew } from './useWhatsNew';
import { SetupWizard } from './SetupWizard';
import { StudyPlanSetup, useStudyOptions } from '../features/study-options';
import { LOADING_MODULES, NativeModuleSelection, type NativeModuleActions, type NativeModulesModel } from '../features/study-options/components/NativeModuleSelection';
import { WeekStrip, type WeekStripMotion } from './WeekStrip';
import { SwipeTrack, type SwipeStep } from './gestures/SwipeTrack';
import { adjacentPlanDay, calendarPreviewWeeks } from './calendarPaging';
import { DayView } from './DayView';
import { WeekView } from './WeekView';
import { MonthView } from './MonthView';
import { monthTitle, shiftMonth } from './monthLayout';
import { WeekEventSheet } from './WeekEventSheet';
import { EventActions } from './EventActions';
import type { ScheduleEntry } from '../types';
import { CourseView } from './CourseView';
import { SettingsView } from './SettingsView';
import { courseProfileOptions, settingsPatch, TEXT_SIZE_SCALE } from './settingsControls';
import { settingsPresentation, useNativePlannerUI, type PlannerTab } from './useNativePlannerUI';
import { hasSupportPreview, subscribeToSupportPreview } from '../support/previewNavigation';
import { useSupportPurchaseRestore } from '../support/ui/SupporterOptions';
import { selectionHaptic } from '../lib/haptics';
import { DualisView } from './DualisView';
import { DualisPager } from './DualisPager';
import { SegmentedNavigation } from './SegmentedNavigation';
import { MailView } from './MailView';
import { goBackInMail, moveEmbeddedMail } from '../mail/embedded';
import { ConfirmDialog } from './ConfirmDialog';
import { CalendarShareDialog } from './CalendarShareDialog';
import { SupportDialog, SupportIconPreview, WidgetPreview, useSupport, closeSupportPreview } from '../support';
import { useWidgets, widgetSnapshot, widgetCourseLabel } from '../widgets';
import { mailProviderForSite } from '../mail/providers';
import { siteConfigurationFor } from '../dhbw/siteConfiguration';
import { blockKey } from './courseBlocks';
import { scheduleModuleKey, filterScheduleEntries, listScheduleModules } from '../schedule/modules';
import { canMarkCalendarEvent, calendarEventWithMark, eventMarkKey, type EventMark } from '../schedule/eventMarks';
import { ensureExactAlarmPermission, ensurePermission } from '../notifications/scheduler';
import { APP_STORE_DEMO_DAY, appStoreDemoScreen } from '../demo/appStoreDemo';
import { feedEnabled, feedEmulatorHost } from '../feed/config';
import { useCampusFeed } from '../feed/useCampusFeed';
import { usePrimaryFeedCourse } from '../feed/usePrimaryFeedCourse';
import { useUsageReporting } from '../feed/useUsageReporting';
import { appointmentEntry } from '../feed/presentation';
import type { FeedNavigation } from '../feed/FeedView';
import {
  addDaysYmd,
  berlinDayKey,
  formatDateLong,
  formatDayLong,
  formatWeekRange,
  formatWeekdayLong,
  isoWeekNumber,
  mondayOfYmd,
  parseYmdKey,
  ymdKey,
} from '../lib/berlinTime';

type CalendarDetails =
  | { day: string; scope: 'selection'; entries: ScheduleEntry[] }
  | { day: string; scope: 'day' };

const calendarViews = [
  { id: 'day', label: 'Tag' },
  { id: 'week', label: 'Woche' },
  { id: 'month', label: 'Monat' },
] as const;

const weekDaysFor = (monday: string) =>
  Array.from({ length: 7 }, (_, i) => ymdKey(addDaysYmd(parseYmdKey(monday), i)));

function canSwipeMainTab(step: SwipeStep, target: Element) {
  if (target.closest('[data-feed-subpage]')) return false;
  const subpages = target.closest<HTMLElement>('[data-tab-scroll]');
  if (!subpages) return true;
  return step === -1 ? subpages.scrollLeft <= 2
    : subpages.scrollLeft >= subpages.scrollWidth - subpages.clientWidth - 2;
}

const FeedView = lazy(() => import('../feed/FeedView').then(module => ({ default: module.FeedView })));

export function App() {
  const demoScreen = appStoreDemoScreen();
  const mainSchedule = useSchedule();
  const primarySettings = mainSchedule.settings ? withCourseProfiles(mainSchedule.settings) : null;
  const profile = primarySettings?.courseProfiles?.find(p => p.id === primarySettings.viewedProfileId);
  const browsing = Boolean(profile && profile.id !== primarySettings?.primaryProfileId && !demoScreen && !mainSchedule.isReviewDemo);
  const viewedSchedule = useViewedSchedule(browsing ? profile : undefined);
  const settings = browsing && primarySettings && profile ? settingsForProfile(primarySettings, profile) : primarySettings;
  const textScale = TEXT_SIZE_SCALE[settings?.textSize ?? 'standard'];
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (textScale === 1) root.style.removeProperty('--planner-text-scale');
    else root.style.setProperty('--planner-text-scale', String(textScale));
    root.toggleAttribute('data-planner-enlarged-text', textScale > 1);
    return () => {
      root.style.removeProperty('--planner-text-scale');
      root.removeAttribute('data-planner-enlarged-text');
    };
  }, [textScale]);
  const { entries, allEntries, availableModules, updatedAt, refreshing, offline, refresh, ensureWeek } = browsing ? viewedSchedule : mainSchedule;
  const isReviewDemo = mainSchedule.isReviewDemo;
  const courseProfiles = primarySettings && !demoScreen && !isReviewDemo ? courseProfileOptions(primarySettings) : [];
  const selectCourseProfile = (id: string) => {
    if (!primarySettings || !courseProfiles.some(profile => profile.id === id && !profile.selected)) return;
    void mainSchedule.applySettings({ ...primarySettings, viewedProfileId: id });
  };
  const changeProfile = (id: string, action: 'primary' | 'remove') => {
    if (!primarySettings || !courseProfiles.some(profile => profile.id === id && !profile.primary)) return;
    const next = action === 'primary' ? makePrimaryProfile(primarySettings, id) : removeCourseProfile(primarySettings, id);
    void mainSchedule.applySettings(next);
  };
  const showFeed = feedEnabled && !demoScreen && (!isReviewDemo || !!feedEmulatorHost);
  const { course: primaryFeedCourse, courseReady: primaryFeedCourseReady, courseError: primaryFeedCourseError } = usePrimaryFeedCourse(
    showFeed && primarySettings?.scheduleSource === 'dhbw-api' ? primarySettings.apiSelection : undefined,
    !!primarySettings,
  );
  const feedNavigation = useRef<FeedNavigation>(null);
  const [requestedFeedPost, setRequestedFeedPost] = useState<string>();
  const [feedAccountOpen, setFeedAccountOpen] = useState(false);
  const applySettings = (next: AppSettings) => {
    if (!browsing || !primarySettings || !profile) return mainSchedule.applySettings(next);
    // Global options stay shared; source and module filters belong to the viewed course.
    return mainSchedule.applySettings({ ...next,
      scheduleSource: primarySettings.scheduleSource, apiSelection: primarySettings.apiSelection,
      raplaLink: primarySettings.raplaLink, rapla: primarySettings.rapla, hiddenModules: primarySettings.hiddenModules,
      courseProfiles: (next.courseProfiles ?? []).map(p => p.id === profile.id ? profileFromSettings(next, p.id, p.name) : p),
    });
  };
  const [systemThemeMode, setSystemThemeMode] = useState<ResolvedTheme>(() => systemTheme());
  const darkTheme = (settings?.themeMode === 'light' || settings?.themeMode === 'dark'
    ? settings.themeMode : systemThemeMode) === 'dark';
  const mensaTarget = settings?.mensaAuto && settings.apiSelection ? settings.apiSelection.site : settings?.mensa ?? 'RV';
  const [mensaFacilities, setMensaFacilities] = useState<Partial<Record<string, string>>>({});
  const dining = useMensa(
    mensaTarget,
    (settings?.mensaEnabled ?? true) && Boolean(settings?.rapla || settings?.apiSelection),
  );

  const now = useCurrentTime();
  const today = demoScreen ? APP_STORE_DEMO_DAY : berlinDayKey(now);
  const [section, setSection] = useState<Section>(demoScreen === 'grades' ? 'dualis' : 'calendar');
  const [calendarView, setCalendarView] = useState<CalendarView | null>(() => {
    if (!demoScreen) return null;
    return demoScreen === 'week' ? 'week' : 'day';
  });
  const [dualisPage, setDualisPage] = useState<DualisPage>(demoScreen === 'grades' ? 'exams' : 'overview');
  const [selectedDay, setSelectedDay] = useState<string>(today);
  const [selectedBlockKey, setSelectedBlockKey] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [nativeSettingsDetail, setNativeSettingsDetail] = useState<'modules' | 'support' | null>(null);
  const [moduleProfileId, setModuleProfileId] = useState<string>();
  const moduleProfile = primarySettings?.courseProfiles?.find(course => course.id === moduleProfileId);
  const moduleTargetsPrimary = moduleProfile?.id === primarySettings?.primaryProfileId;
  const moduleTargetsCalendar = moduleProfile?.id === profile?.id;
  const separateModuleProfile = moduleProfile && !moduleTargetsPrimary && !moduleTargetsCalendar ? moduleProfile : undefined;
  const separateModuleSchedule = useViewedSchedule(separateModuleProfile);
  const moduleSchedule = separateModuleProfile ? separateModuleSchedule
    : moduleTargetsPrimary || !browsing ? mainSchedule : viewedSchedule;
  const moduleSettings = primarySettings && moduleProfile ? settingsForProfile(primarySettings, moduleProfile) : settings;
  const moduleCourseLabel = moduleProfile?.name ?? settings?.apiSelection?.course ?? settings?.rapla?.file;
  const loadingModuleCourse = Boolean(separateModuleProfile && !moduleSchedule.updatedAt && moduleSchedule.refreshing);
  const [nativeModulesModel, setNativeModulesModel] = useState<NativeModulesModel | null>(null);
  const nativeModuleActions = useRef<NativeModuleActions>(null);
  const [supportPreview, setSupportPreview] = useState<'widgets' | 'icon' | null>(null);
  const [nativeRaplaError, setNativeRaplaError] = useState(false);
  const [addingCourse, setAddingCourse] = useState(false);
  const [pendingCourse, setPendingCourse] = useState<AppSettings | null>(null);
  const [studyNotice, setStudyNotice] = useState<string | null>(null);
  const [openModules, setOpenModules] = useState(false);
  const newCourseForOptions = useRef<string | null>(null);
  const optionBaseModules = listScheduleModules(allEntries.filter(e => !(settings?.apiSelection?.additionalCourses ?? []).includes(e.course ?? '')));
  const hasStudyOptions = useStudyOptions(settings, optionBaseModules, updatedAt);
  const [managingCourses, setManagingCourses] = useState(false);
  const [calendarShareOpen, setCalendarShareOpen] = useState(false);
  const [calendarShareBusy, setCalendarShareBusy] = useState(false);
  const [showHiddenModules, setShowHiddenModules] = useState(false);
  const [actionEntry, setActionEntry] = useState<ScheduleEntry | null>(null);
  const [confirmModuleKey, setConfirmModuleKey] = useState<string | null>(null);
  const [calendarDetails, setCalendarDetails] = useState<CalendarDetails | null>(null);

  const activeCalendarView = calendarView ?? settings?.defaultCalendarView ?? 'day';
  const [mensaAtBottom, setMensaAtBottom] = useState(false);
  const weekStrip = useRef<WeekStripMotion>(null);
  const mailProvider = mailProviderForSite(primarySettings?.apiSelection?.site);
  const siteConfig = siteConfigurationFor(primarySettings?.apiSelection?.site);
  const showMailTab = Boolean(primarySettings?.apiSelection?.site);

  const inSettings = showSettings;
  const inCalendar = section === 'calendar' && !inSettings;
  const inDualis = section === 'dualis' && !inSettings;
  const dualisProtection = useDualisProtection(inDualis);
  const dualis = useDualis(primarySettings?.apiSelection?.site, dualisProtection.offerAfterLogin,
    Boolean(primarySettings) && inDualis && !dualisProtection.locked);
  const inMail = section === 'mail' && !inSettings;
  const inFeed = section === 'feed' && !inSettings && showFeed;
  const campusFeed = useCampusFeed(showFeed, true, inFeed);
  useUsageReporting(showFeed && !isReviewDemo && !!primarySettings && campusFeed.initialized,
    primarySettings?.apiSelection, campusFeed.identity?.uid, campusFeed.viewer?.follows);
  const [dualisPrepared, setDualisPrepared] = useState(false);
  useEffect(() => {
    if (inDualis || inFeed) setDualisPrepared(true);
  }, [inDualis, inFeed]);
  const support = useSupport(Boolean(settings) && !demoScreen && !isReviewDemo,
    Boolean(settings?.rapla || settings?.apiSelection),
    inCalendar && Boolean(updatedAt) && !refreshing && !offline && !addingCourse && !pendingCourse &&
    !managingCourses && !calendarShareOpen && !studyNotice && !calendarDetails && !selectedBlockKey && !actionEntry && !confirmModuleKey &&
    !(hasStudyOptions && settings?.apiSelection?.optionsConfiguredKey !== hasStudyOptions && settings?.apiSelection?.optionsNoticeKey !== hasStudyOptions));

  const restorePurchase = useSupportPurchaseRestore(support.supported);
  const configured = Boolean(settings?.rapla || (settings?.scheduleSource === 'dhbw-api' && settings.apiSelection));
  const settingsScope = nativeSettingsDetail ?? (openModules ? 'modules' : null);
  const showTabBar = configured && !addingCourse && !pendingCourse;
  const previewOpen = useSyncExternalStore(subscribeToSupportPreview, hasSupportPreview);
  const interactionBlocked = support.open || dualisProtection.offerOpen || Boolean(calendarShareOpen || (inCalendar && calendarDetails) || studyNotice || actionEntry || confirmModuleKey);
  const whatsNew = useWhatsNew(settings && !demoScreen && !isReviewDemo ? configured : undefined,
    inCalendar && !interactionBlocked && !managingCourses && !selectedBlockKey && !addingCourse && !pendingCourse);
  const showWhatsNew = Boolean(whatsNew.update);
  useLayoutEffect(() => {
    // The inline banner shifts the iOS control's anchor without resizing it.
    window.dispatchEvent(new Event('planner-segments-layout'));
  }, [showWhatsNew]);
  const iosModuleScope = Capacitor.getPlatform() === 'ios' && inSettings && settingsScope === 'modules' && !interactionBlocked;

  const selectTab = (tab: PlannerTab) => {
    setModuleProfileId(undefined);
    setNativeSettingsDetail(null);
    setSupportPreview(null);
    setShowSettings(false);
    setSection(tab);
  };
  const openFeedPost = (id: string) => {
    setCalendarDetails(null);
    selectTab('feed');
    setRequestedFeedPost(id);
  };
  const closeSettings = () => {
    if (supportPreview) {
      setSupportPreview(null);
      return;
    }
    if (nativeSettingsDetail) {
      setNativeSettingsDetail(null);
      setModuleProfileId(undefined);
      return;
    }
    setOpenModules(false);
    setNativeRaplaError(false);
    setShowSettings(false);
  };
  const openCourseModules = (id?: string) => {
    if (id && !courseProfiles.some(course => course.id === id)) return;
    setModuleProfileId(id);
    setNativeSettingsDetail('modules');
  };
  const applyModuleSettings = (next: AppSettings) => {
    const id = moduleProfileId ?? primarySettings?.viewedProfileId;
    if (!primarySettings || !id) {
      void applySettings(next);
      return;
    }
    const { hiddenModules, apiSelection } = next;
    void mainSchedule.applySettings(saveCourseProfileModules(primarySettings, id, { hiddenModules, apiSelection }));
  };
  const applySettingsViewChange = (next: AppSettings) => {
    if (next.defaultCalendarView !== settings?.defaultCalendarView) setCalendarView(next.defaultCalendarView);
    void applySettings(next);
  };

  useAppReview(Boolean(settings) && !demoScreen && !isReviewDemo,
    support.promptReady && !support.open && !support.busy);

  useWidgets(primarySettings && support.loaded && !demoScreen && !isReviewDemo ? widgetSnapshot({
    unlocked: support.goldUnlocked, entries: mainSchedule.entries, updatedAt: mainSchedule.updatedAt,
    loadedWeeks: mainSchedule.loadedWeeks, fullCourse: primarySettings.scheduleSource === 'dhbw-api',
    profileId: primarySettings.primaryProfileId ?? 'primary',
    course: widgetCourseLabel(primarySettings),
    now,
  }) : null, link => {
    if (!primarySettings) return;
    setSection('calendar'); setShowSettings(false); setAddingCourse(false); setManagingCourses(false);
    setNativeSettingsDetail(null); setModuleProfileId(undefined); setSupportPreview(null); setOpenModules(false);
    setCalendarShareOpen(false); setCalendarDetails(null); setSelectedBlockKey(null); setStudyNotice(null);
    if (link === 'support') { support.show(); return; }
    const target = primarySettings.courseProfiles?.find(p => p.id === link.profileId) ?? primarySettings.courseProfiles?.find(p => p.id === primarySettings.primaryProfileId);
    if (target && target.id !== primarySettings.viewedProfileId) void mainSchedule.applySettings({ ...primarySettings, viewedProfileId: target.id });
    setSelectedDay(link.date); setCalendarView('day'); void mainSchedule.ensureWeek(ymdKey(mondayOfYmd(parseYmdKey(link.date))));
  });

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemThemeMode(media.matches ? 'dark' : 'light');
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const configuredMode = settings?.themeMode ?? readThemeHint();
    applyTheme(isThemeMode(configuredMode) ? configuredMode : 'auto', systemThemeMode);
  }, [settings?.themeMode, systemThemeMode]);

  useEffect(() => {
    if (section === 'mail' && !showMailTab) setSection('calendar');
  }, [section, showMailTab]);

  useEffect(() => {
    const selection = settings?.scheduleSource === 'dhbw-api' ? settings.apiSelection : null;
    if (!settings || !selection || !hasStudyOptions || selection.optionsConfiguredKey === hasStudyOptions || selection.optionsNoticeKey === hasStudyOptions || offline || !updatedAt ||
        demoScreen || isReviewDemo || addingCourse || managingCourses || calendarShareOpen || support.open ||
        inSettings || calendarDetails || selectedBlockKey || section !== 'calendar') return;
    const fresh = newCourseForOptions.current === selection.course;
    newCourseForOptions.current = null;
    void applySettings({...settings, apiSelection:{...selection, optionsNoticeSeen:true, optionsNoticeKey:hasStudyOptions}});
    if (fresh) { setOpenModules(true); setShowSettings(true); }
    else setStudyNotice(selection.course);
  }, [settings?.apiSelection?.course, settings?.apiSelection?.optionsConfiguredKey, settings?.apiSelection?.optionsNoticeKey, hasStudyOptions,
    offline, updatedAt, demoScreen, isReviewDemo, addingCourse, managingCourses, calendarShareOpen,
    inSettings, calendarDetails, selectedBlockKey, section, browsing, support.open]);

  // Zurück-Button: eine Ebene abbauen (Entscheidung in backNavigation.ts).
  useBackButton(() => {
    if (closeSupportPreview()) return true;
    if (dualisProtection.offerOpen) { void dualisProtection.dismissOffer(); return true; }
    if (support.open) { support.close(); return true; }
    if (pendingCourse) { setPendingCourse(null); return true; }
    if (studyNotice) { setStudyNotice(null); return true; }
    if (addingCourse) { setAddingCourse(false); return true; }
    if (managingCourses) { setManagingCourses(false); return true; }
    if (actionEntry) { setActionEntry(null); return true; }
    if (calendarShareOpen) { if (!calendarShareBusy) setCalendarShareOpen(false); return true; }
    if (inFeed && feedNavigation.current?.back()) return true;
    if (inMail && mailProvider && Capacitor.getPlatform() === 'android') {
      void goBackInMail().then(handled => {
        if (!handled) setSection(current => current === 'mail' ? 'calendar' : current);
      });
      return true;
    }
    const action = resolveBackAction({
      showSettings: inSettings,
      weekDetailsOpen: Boolean(calendarDetails),
      selectedBlockKey,
      section,
      calendarView: activeCalendarView,
      dualisPage,
      dualisLoggedIn: dualis.loginState === 'logged-in',
    });
    switch (action) {
      case 'close-week-details':
        setCalendarDetails(null);
        return true;
      case 'close-settings':
        closeSettings();
        return true;
      case 'close-course':
        setSelectedBlockKey(null);
        return true;
      case 'to-calendar':
        setSection('calendar');
        return true;
      case 'to-dualis-overview':
        setDualisPage('overview');
        return true;
      case 'to-calendar-day':
        setCalendarView('day');
        return true;
      case 'exit-app':
        return false;
    }
  });

  useEffect(() => {
    setSelectedBlockKey(null);
    setCalendarDetails(null);
    setConfirmModuleKey(null);
    setShowHiddenModules(false);
  }, [primarySettings?.viewedProfileId]);

  const monday = ymdKey(mondayOfYmd(parseYmdKey(selectedDay)));
  useEffect(() => { setCalendarDetails(null); }, [monday, selectedDay.slice(0, 7), activeCalendarView]);
  const todayMonday = ymdKey(mondayOfYmd(parseYmdKey(today)));
  const selectedMonth = selectedDay.slice(0, 7);
  useEffect(() => {
    if (settings?.scheduleSource !== 'rapla' || !settings.rapla) return;
    let current = true;
    const weeks = calendarPreviewWeeks(selectedDay, activeCalendarView);
    void (async () => {
      for (let index = 0; current && index < weeks.length; index += 3) {
        await Promise.all(weeks.slice(index, index + 3).map(ensureWeek));
      }
    })();
    return () => { current = false; };
  }, [selectedDay, activeCalendarView, ensureWeek, settings?.rapla, settings?.scheduleSource]);

  const courseEntries = showHiddenModules ? filterScheduleEntries(allEntries, [], settings?.apiSelection) : entries;
  const appointments = useMemo(() => campusFeed.registrations.map(appointmentEntry), [campusFeed.registrations]);
  const eventMarks = settings?.eventMarks;
  const calendarProfileId = profile?.id ?? 'primary';
  const displayEntries = useMemo(() => {
    const marked = courseEntries.map(entry => calendarEventWithMark(entry, eventMarks, calendarProfileId));
    return appointments.length
      ? [...marked, ...appointments].sort((a, b) => a.start.getTime() - b.start.getTime())
      : marked;
  }, [courseEntries, appointments, eventMarks, calendarProfileId]);

  const busyDays = useMemo(() => new Set(displayEntries.map((e) => berlinDayKey(e.start))), [displayEntries]);
  const scheduledDays = useMemo(() => new Set([...filterScheduleEntries(allEntries, [], settings?.apiSelection), ...appointments].map((e) => berlinDayKey(e.start))), [allEntries, settings?.apiSelection, appointments]);
  const blockEntries = useMemo(
    () => (selectedBlockKey ? displayEntries.filter((e) => blockKey(e) === selectedBlockKey) : []),
    [displayEntries, selectedBlockKey],
  );
  const entriesByDay = useMemo(() => {
    const map: Record<string, typeof displayEntries> = {};
    for (const e of displayEntries) {
      const key = berlinDayKey(e.start);
      (map[key] ??= []).push(e);
    }
    return map;
  }, [displayEntries]);
  const selectedBlock = blockEntries[0] ?? null;

  const toggleModuleKey = (mKey: string) => {
    if (!settings || !mKey) return;
    const hidden = new Set(settings.hiddenModules);
    if (hidden.has(mKey)) hidden.delete(mKey);
    else hidden.add(mKey);
    void applySettings({ ...settings, hiddenModules: [...hidden] });
  };

  const dualisLoggedIn = dualis.loginState === 'logged-in';
  const showsReviewDemo = isReviewDemo || dualis.isReviewDemo;

  // Kopf: Titel/Untertitel je nach Bereich und Unteransicht.
  let title: string;
  let subtitle: string | null;
  if (inSettings) {
    title = settingsScope === 'modules' ? 'Module und Wahlkurse'
      : settingsScope === 'support' ? 'App unterstützen' : 'Einstellungen';
    subtitle = null;
  } else if (inFeed) {
    title = 'Feed';
    subtitle = null;
  } else if (inMail) {
    title = 'Mail';
    subtitle = null;
  } else if (inDualis) {
    title = 'Dualis';
    subtitle = 'Noten und Prüfungen';
  } else if (selectedBlock) {
    title = selectedBlock.title;
    subtitle = `${blockEntries.length} ${blockEntries.length === 1 ? 'Termin' : 'Termine'}`;
  } else if (activeCalendarView === 'day') {
    if (selectedDay === today) {
      title = 'Heute';
      subtitle = formatDayLong(parseYmdKey(selectedDay));
    } else {
      const ymd = parseYmdKey(selectedDay);
      title = formatWeekdayLong(ymd);
      subtitle = formatDateLong(ymd);
    }
  } else if (activeCalendarView === 'month') {
    title = monthTitle(selectedDay);
    subtitle = null;
  } else {
    title = `KW ${isoWeekNumber(parseYmdKey(monday))}`;
    subtitle = formatWeekRange(parseYmdKey(monday));
  }

  const showTodayBtn =
    inCalendar &&
    !selectedBlock &&
    ((activeCalendarView === 'day' && selectedDay !== today) ||
      (activeCalendarView === 'week' && monday !== todayMonday) ||
      (activeCalendarView === 'month' && selectedMonth !== today.slice(0, 7)));

  const showMensaBackground = inCalendar && !selectedBlock && activeCalendarView === 'day' && mensaAtBottom;
  const nativeUI = useNativePlannerUI({
    theme: settings?.themeMode ?? 'auto',
    textScale,
    header: showTabBar ? {
      title, subtitle, back: Boolean(inSettings || (inCalendar && selectedBlock)), today: showTodayBtn,
      share: Boolean(inCalendar && !selectedBlock), showSettings: !inSettings && !inFeed,
      showFeedAccount: inFeed,
      hiddenModules: inCalendar && !selectedBlock && settings?.hiddenModules.length
        ? { count: settings.hiddenModules.length, showing: showHiddenModules } : undefined,
      profiles: inCalendar && !selectedBlock && courseProfiles.length ? courseProfiles : undefined,
    } : null,
    tabs: {
      selected: section,
      visible: showTabBar && !inSettings,
      feedEnabled: showFeed,
      mailLabel: showMailTab ? `${mailProvider?.label ?? siteConfig.label} Uni-Mail` : undefined,
      blocked: interactionBlocked || Boolean(supportPreview) || previewOpen,
      mensaBackground: showMensaBackground,
      feedAccountOpen: inFeed && feedAccountOpen,
    },
    settings: settings && showTabBar && inSettings && (!settingsScope || iosModuleScope) && !interactionBlocked ? {
      ...settingsPresentation(settings, updatedAt, courseProfiles),
      raplaError: nativeRaplaError,
      restoreBusy: restorePurchase.busy,
      dualisProtection: dualisProtection.available ? dualisProtection.enabled ?? undefined : undefined,
      dualisProtectionMessage: dualisProtection.message,
      restoreMessage: restorePurchase.message,
    } : null,
    modules: iosModuleScope ? { ...(nativeModulesModel ?? LOADING_MODULES), courseLabel: moduleCourseLabel } : null,
    settingsPreviewVisible: Boolean(inSettings && supportPreview),
  }, ({ action, value }) => {
    if (action === 'tab' && (value === 'calendar' || value === 'dualis' || (value === 'mail' && showMailTab) || (value === 'feed' && showFeed))) {
      if (!inSettings && !interactionBlocked && !(inFeed && feedAccountOpen) && showTabBar) selectTab(value);
      return;
    }
    if (!settings || !showTabBar) return;
    switch (action) {
      case 'openSettings': if (!interactionBlocked) openSettings(); return;
      case 'openFeedAccount':
        if (inFeed && !interactionBlocked) setFeedAccountOpen(true);
        return;
      case 'headerBack':
        if (inSettings) closeSettings();
        else setSelectedBlockKey(null);
        return;
      case 'today': selectDay(today); return;
      case 'toggleHiddenModules': setShowHiddenModules((previous) => !previous); return;
      case 'shareCalendar': setCalendarShareOpen(true); return;
      case 'addCourse': setAddingCourse(true); return;
      case 'viewProfile':
        if (typeof value === 'string') selectCourseProfile(value);
        return;
      case 'manageProfiles':
        if (inCalendar && !interactionBlocked) openSettings();
        return;
    }
    if (!inSettings) return;
    switch (action) {
      case 'closeSettings': closeSettings(); return;
      case 'makePrimary':
      case 'removeProfile':
        if (typeof value === 'string') changeProfile(value, action === 'makePrimary' ? 'primary' : 'remove');
        return;
      case 'modules': openCourseModules(typeof value === 'string' ? value : undefined); return;
      case 'supportDetails': setNativeSettingsDetail('support'); return;
      case 'supportWidgets': setSupportPreview('widgets'); return;
      case 'supportIcon': setSupportPreview('icon'); return;
      case 'support': support.show(); return;
      case 'restore': void restorePurchase.restore(); return;
      case 'dualisProtection':
        if (typeof value === 'boolean') void dualisProtection.authenticate(value);
        return;
      default: {
        if (iosModuleScope && action.startsWith('module')) {
          nativeModuleActions.current?.perform(action, value);
          return;
        }
        const patch = settingsPatch(settings, action, value);
        if (action === 'raplaLink') setNativeRaplaError(!patch);
        if (!patch || Object.entries(patch).every(([key, value]) => settings[key as keyof AppSettings] === value)) return;
        if (action === 'mensa' || action === 'defaultCalendarView') selectionHaptic();
        applySettingsViewChange({ ...settings, ...patch });
      }
    }
  });

  if (settings === null) {
    return <div className="splash">Lade …</div>;
  }

  if (pendingCourse) {
    return <StudyPlanSetup settings={pendingCourse} onCancel={() => setPendingCourse(null)} onSave={source => {
      setPendingCourse(null);
      newCourseForOptions.current = null;
      if (addingCourse && primarySettings) {
        void mainSchedule.applySettings(addCourseProfile(primarySettings, source));
        setAddingCourse(false); setShowSettings(false); setSection('calendar');
      } else {
        void ensurePermission();
        void applySettings(source);
      }
    }} />;
  }

  if (addingCourse && primarySettings) {
    const saveCourse = (source: AppSettings) => {
      newCourseForOptions.current = source.apiSelection?.course ?? null;
      void mainSchedule.applySettings(addCourseProfile(primarySettings, source));
      setAddingCourse(false);
      setSection('calendar');
      setShowSettings(false);
    };
    return <SetupWizard onCancel={() => setAddingCourse(false)}
      onSaveRapla={(link, config) => saveCourse({ ...primarySettings, raplaLink: link, rapla: config,
        scheduleSource: 'rapla', apiSelection: null, hiddenModules: [] })}
      onSaveApi={selection => setPendingCourse({ ...primarySettings, raplaLink: '', rapla: null,
        scheduleSource: 'dhbw-api', apiSelection: selection, hiddenModules: [] })} />;
  }

  // Erststart: geführter API-Modus oder manueller Rapla-Fallback.
  if (!settings.rapla && !(settings.scheduleSource === 'dhbw-api' && settings.apiSelection)) {
    return (
      <SetupWizard
        initialLink={settings.raplaLink}
        onSaveRapla={(link, config) => {
          void ensurePermission();
          void ensureExactAlarmPermission();
          void applySettings({
            ...settings,
            raplaLink: link,
            rapla: config,
            scheduleSource: 'rapla',
            apiSelection: null,
            mensaAuto: false,
            hiddenModules: [],
          });
        }}
        onSaveApi={(selection) => {
          setPendingCourse({
            ...settings,
            raplaLink: '',
            rapla: null,
            scheduleSource: 'dhbw-api',
            apiSelection: selection,
            mensaAuto: true,
            mensa: selection.site,
            hiddenModules: [],
          });
        }}
      />
    );
  }

  const selectDay = (day: string) => {
    setSelectedBlockKey(null);
    setSelectedDay(day);
    void ensureWeek(ymdKey(mondayOfYmd(parseYmdKey(day))));
  };

  const previousDay = adjacentPlanDay(selectedDay, -1, today, scheduledDays);
  const nextDay = adjacentPlanDay(selectedDay, 1, today, scheduledDays);
  const dayOfWeek = (step: SwipeStep) => ymdKey(addDaysYmd(parseYmdKey(monday), step * 7));
  const monthDay = (step: SwipeStep) => shiftMonth(selectedDay, step);
  const calendarDate = (step: SwipeStep) => activeCalendarView === 'day' ? step < 0 ? previousDay : nextDay
    : activeCalendarView === 'week' ? dayOfWeek(step) : monthDay(step);
  const changeCalendarDate = (step: SwipeStep) => selectDay(calendarDate(step));
  const activeCalendarKey = activeCalendarView === 'week' ? monday : selectedDay;
  const hiddenModuleKeys = new Set(settings.hiddenModules);
  const openEntryActions = (entry: ScheduleEntry) => {
    if (!canMarkCalendarEvent(entry)) return;
    if (demoScreen || isReviewDemo) setConfirmModuleKey(scheduleModuleKey(entry));
    else setActionEntry(entry);
  };
  const openCalendarDay = (day: string) => { selectDay(day); setCalendarView('day'); };
  const selectEntry = (entry: ScheduleEntry) => {
    if (entry.feedPostId) openFeedPost(entry.feedPostId);
    else setCalendarDetails({ day: berlinDayKey(entry.start), scope: 'selection', entries: [entry] });
  };
  const changeEventMark = (entry: ScheduleEntry, mark: EventMark | '') => {
    const marks = { ...eventMarks };
    const key = eventMarkKey(entry, calendarProfileId);
    if (mark) marks[key] = mark;
    else delete marks[key];
    void applySettings({ ...settings, eventMarks: marks });
  };

  const calendarContent = (date: string) => {
    switch (activeCalendarView) {
      case 'day':
        return <DayView entries={entriesByDay[date] ?? []}
          active={inCalendar && date === selectedDay} onMensaAtBottom={setMensaAtBottom}
          hiddenModuleKeys={hiddenModuleKeys} onEntryActions={openEntryActions}
          dining={settings.mensaEnabled ? {
            ...dining, selectedDay: date, homeSite: settings.apiSelection?.site,
            selectedFacilityId: mensaFacilities[dining.profile.site],
            onSelectFacility: (id) => setMensaFacilities(previous => ({ ...previous, [dining.profile.site]: id })),
            onSelectSite: (site) => void applySettings({ ...settings, mensaEnabled: true, mensaAuto: false, mensa: site }),
          } : null}
          onSelectEntry={selectEntry} selectedDay={date} onShowNextWeek={showNextWeek}
          onRefresh={refresh} refreshing={refreshing} />;
      case 'month':
        return <MonthView selectedDay={date} today={today} entriesByDay={entriesByDay}
          onSelectDay={(day) => setCalendarDetails({ day, scope: 'day' })} onShiftMonth={changeCalendarDate} />;
      case 'week':
        return <WeekView weekDays={weekDaysFor(date)} entriesByDay={entriesByDay} today={today} now={now}
          hourHeight={settings.calendarHourHeight} scheduledDays={scheduledDays} hiddenModuleKeys={hiddenModuleKeys} onEntryActions={openEntryActions}
          onHourHeightChange={(newHeight) => void applySettings({ ...settings, calendarHourHeight: newHeight })}
          onOpenDay={openCalendarDay} onSelectEntries={(day, selectedEntries) => setCalendarDetails({ day, scope: 'selection', entries: selectedEntries })}
          onSwipeWeek={changeCalendarDate} />;
    }
  };

  const showNextWeek = () => {
    const nextMonday = ymdKey(addDaysYmd(parseYmdKey(monday), 7));
    selectDay(nextMonday);
    setCalendarView('week');
  };

  const openSettings = () => {
    setModuleProfileId(undefined);
    setNativeSettingsDetail(null);
    setSupportPreview(null);
    setNativeRaplaError(false);
    setShowSettings(true);
  };

  const mainTabs: PlannerTab[] = ['calendar', ...(showFeed ? ['feed' as const] : []), 'dualis', ...(showMailTab ? ['mail' as const] : [])];
  const activeTabIndex = Math.max(0, mainTabs.indexOf(section));
  const iosSegments = nativeUI && Capacitor.getPlatform() === 'ios' && !interactionBlocked && !inSettings;
  const tabContent = (tab: PlannerTab) => {
    switch (tab) {
      case 'mail': return <MailView site={primarySettings?.apiSelection?.site ?? ''} nativeNavigation={nativeUI} dark={darkTheme} active={inMail} prepare={inDualis || inMail} />;
      case 'feed': return <Suspense fallback={<p className="splash">Feed wird geladen …</p>}>
        <FeedView ref={feedNavigation} active={inFeed} iosNative={iosSegments} account={campusFeed} now={now.getTime()} site={primarySettings?.apiSelection?.site}
          primaryCourse={primaryFeedCourse} primaryCourseReady={primaryFeedCourseReady} primaryCourseError={primaryFeedCourseError}
          requestedPost={requestedFeedPost} consumeRequestedPost={setRequestedFeedPost}
          accountOpen={feedAccountOpen} onAccountOpenChange={setFeedAccountOpen} onOpenPost={openFeedPost}
          onCalendar={startsAt => { selectTab('calendar'); openCalendarDay(berlinDayKey(new Date(startsAt))); }} />
      </Suspense>;
      case 'dualis': return dualisProtection.locked
        ? <div className="dualis dualis--unlock" aria-busy={dualisProtection.busy}>
            {inDualis && (dualisProtection.retryRequired
              ? <button type="button" className="setup__button" disabled={dualisProtection.busy}
                  onClick={() => void dualisProtection.authenticate()}>Entsperren</button>
              : dualisProtection.enabled === null && dualisProtection.message
                ? <p role="status">{dualisProtection.message}</p>
                : <span className="setup__spinner" role="status" aria-label="Dualis wird entsperrt" />)}
          </div>
        : (dualisPrepared || inDualis || inFeed) && (dualisLoggedIn
        ? <DualisPager dualis={dualis} site={primarySettings?.apiSelection?.site} page={dualisPage}
            onChange={setDualisPage} iosNative={iosSegments && inDualis} />
        : <DualisView dualis={dualis} site={primarySettings?.apiSelection?.site} page={dualisPage} />);
      case 'calendar': return selectedBlock
        ? <CourseView entries={blockEntries} today={today} onOpenDay={openCalendarDay} onBack={() => setSelectedBlockKey(null)} />
        : <>
          {whatsNew.update && (
            <aside className="whats-new" aria-labelledby="whats-new-title">
              <div className="whats-new__header">
                <h2 id="whats-new-title">{whatsNew.update.title}</h2>
                <button type="button" onClick={whatsNew.dismiss} aria-label="Hinweis schließen">×</button>
              </div>
              <ul>{whatsNew.update.changes.map(change => <li key={change}>{change}</li>)}</ul>
            </aside>
          )}
          <div className={`app__viewbar${offline ? ' is-offline' : ''}`}>
            {nativeUI && !offline && <div className="app__calendar-caption">
              <strong>{title}</strong>
              {subtitle && <span>{subtitle}</span>}
            </div>}
            {offline && (
              <div className="app__offline" aria-label="Offline - gespeicherter Stand wird angezeigt.">Offline</div>
            )}
            <SegmentedNavigation className="calendar-view-switch" label="Kalenderansicht"
              iosNative={iosSegments && inCalendar ? 'calendar' : undefined}
              items={calendarViews} selected={activeCalendarView} onSelect={setCalendarView} />
          </div>
          {activeCalendarView === 'day' && <WeekStrip ref={weekStrip}
            monday={monday} selected={selectedDay} previous={previousDay} next={nextDay} today={today}
            busyDays={busyDays} scheduledDays={scheduledDays} onSelect={selectDay} onWeekChange={selectDay} />}
          <SwipeTrack key={activeCalendarView} activeKey={activeCalendarView === 'month' ? selectedMonth : activeCalendarKey} disabled={!inCalendar || interactionBlocked}
            onChange={changeCalendarDate} onMovement={(offset, width) => weekStrip.current?.move(offset, width)}
            panes={([-1, 0, 1] as const).map(step => {
              const date = step ? calendarDate(step) : activeCalendarKey;
              return { key: activeCalendarView === 'month' ? date.slice(0, 7) : date, position: step, content: calendarContent(date) };
            })}
          />
        </>;
    }
  };

  const tabsOverlayContent = nativeUI && showTabBar && (inCalendar || inDualis || inFeed);
  return (
    <div data-highlight-online={settings.highlightOnlineEvents || undefined} className={`app${nativeUI ? ' app--native-tabs' : ''}${tabsOverlayContent ? ' app--scroll-behind-tabs' : ''}${inFeed ? ' app--feed-tab' : ''}${showMensaBackground ? ' app--mensa-bottom' : ''}`}>
      {!nativeUI && <header className="app__header">
        <div className="app__date">
          {((inCalendar && selectedBlock) || inSettings) && (
            <button
              className="app__backbtn"
              aria-label={inSettings ? 'Zurück' : 'Zurück zum Kalender'}
              onClick={() => {
                if (inSettings) closeSettings();
                else setSelectedBlockKey(null);
              }}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
          )}
          <h1 className="app__day">{inSettings ? 'Einstellungen' : title}</h1>
          <p className={`app__subtitle${subtitle ? '' : ' is-placeholder'}`}>{subtitle ?? ' '}</p>
        </div>
        <div className="app__actions">
          {showTodayBtn && (
            <button className="app__todaybtn" onClick={() => selectDay(today)}>
              Heute
            </button>
          )}
          {inCalendar && !selectedBlock && (
            <>
              {settings.hiddenModules.length > 0 && (
                <button
                  className={`iconbtn${showHiddenModules ? ' is-active' : ''}`}
                  aria-label={
                    showHiddenModules
                      ? 'Ausgeblendete Module ausblenden'
                      : `${settings.hiddenModules.length} ausgeblendete Module anzeigen`
                  }
                  title={
                    showHiddenModules
                      ? 'Ausgeblendete Module ausblenden'
                      : `${settings.hiddenModules.length} ausgeblendete Module anzeigen`
                  }
                  onClick={() => setShowHiddenModules((prev) => !prev)}
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                  </svg>
                  <span className="iconbtn__badge">{settings.hiddenModules.length}</span>
                </button>
              )}
              {!demoScreen && !isReviewDemo && primarySettings && (
                <CourseProfiles settings={primarySettings} onChange={next => void mainSchedule.applySettings(next)}
                  onOpenSettings={openSettings} managing={managingCourses} onManage={setManagingCourses} />
              )}
              {Capacitor.isNativePlatform() && <button
                className="iconbtn"
                aria-label="Stundenplan teilen"
                title="Stundenplan mit Kalender teilen"
                onClick={() => setCalendarShareOpen(true)}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3v12" /><path d="m7 8 5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
                </svg>
              </button>}
            </>
          )}
          {inFeed && <button type="button" className="iconbtn" aria-label="Feed-Konto" aria-haspopup="dialog"
            onClick={() => setFeedAccountOpen(true)}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="9" r="2.5" />
              <path d="M6 18a6 6 0 0 1 12 0" />
            </svg>
          </button>}
          {!inSettings && !inFeed && (
            <button className="iconbtn" aria-label="Einstellungen" onClick={openSettings}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h0a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55h0a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v0a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z" />
              </svg>
            </button>
          )}
        </div>
      </header>}

      {showsReviewDemo && (
        <p className="app__review-demo" role="status">
          App-Review-Demo · ausschließlich Beispieldaten
        </p>
      )}

      {inSettings && (
        nativeUI && iosModuleScope ? !loadingModuleCourse && moduleSettings && <NativeModuleSelection
          key={moduleProfileId ?? moduleSettings.apiSelection?.course ?? moduleSettings.raplaLink}
          ref={nativeModuleActions}
          settings={moduleSettings}
          modules={moduleSchedule.availableModules}
          entries={moduleSchedule.allEntries}
          onChange={applyModuleSettings}
          onModel={setNativeModulesModel}
        /> : (!nativeUI || settingsScope || support.open) && <SettingsView
          scope={settingsScope ?? 'all'}
          onSupport={support.show}
          goldUnlocked={support.goldUnlocked}
          onSupportRestored={support.supported}
          settings={settingsScope === 'modules' ? moduleSettings ?? settings : settings}
          availableModules={settingsScope === 'modules' ? moduleSchedule.availableModules : availableModules}
          scheduleEntries={settingsScope === 'modules' ? moduleSchedule.allEntries : allEntries}
          moduleCourseLabel={moduleCourseLabel}
          loadingModuleCourse={loadingModuleCourse}
          openModules={openModules}
          updatedAt={updatedAt}
          onChange={settingsScope === 'modules' ? applyModuleSettings : applySettingsViewChange}
          profiles={courseProfiles}
          onSelectProfile={selectCourseProfile}
          onSelectModules={openCourseModules}
          onMakePrimary={id => changeProfile(id, 'primary')}
          onRemoveProfile={id => changeProfile(id, 'remove')}
          onChangeSource={() => setAddingCourse(true)}
          onClose={closeSettings}
          dualisProtection={!nativeUI && dualisProtection.available ? dualisProtection : undefined}
        />
      )}

      <div className="app__tab-content" hidden={inSettings}>
        <SwipeTrack kind="tabs" activeKey={section} disabled={interactionBlocked || inSettings || (inFeed && feedAccountOpen) || (!inFeed && !inDualis)}
          canStart={(step, target) => !(inDualis && step === -1 && !showFeed) && canSwipeMainTab(step, target)}
          onChange={(step) => {
            const target = mainTabs[activeTabIndex + step];
            if (target) selectTab(target);
          }}
          onMovement={(offset, width) => {
            if (iosSegments) window.dispatchEvent(new CustomEvent('planner-tabs-movement', { detail: offset }));
            if (mailProvider && (inDualis || inMail)) moveEmbeddedMail(inMail ? 0 : Math.max(0, 1 + Math.min(0, offset) / (width || 1)), inMail);
          }}
          panes={mainTabs.map((tab, index) => ({ key: tab, position: index - activeTabIndex, content: tabContent(tab) }))} />
      </div>

      {calendarDetails && inCalendar && (
        <WeekEventSheet day={calendarDetails.day} scope={calendarDetails.scope}
          onEntryActions={openEntryActions}
          entries={calendarDetails.scope === 'day' ? entriesByDay[calendarDetails.day] ?? []
            : calendarDetails.entries.map(entry => (entriesByDay[calendarDetails.day] ?? []).find(candidate =>
                eventMarkKey(candidate, calendarProfileId) === eventMarkKey(entry, calendarProfileId)) ?? entry)}
          highlightOnline={settings.highlightOnlineEvents}
          onClose={() => setCalendarDetails(null)}
          onOpenFeed={openFeedPost}
          onOpenModule={activeCalendarView === 'day' ? entry => {
            setCalendarDetails(null);
            setSelectedBlockKey(blockKey(entry));
          } : undefined}
          onOpenDay={activeCalendarView === 'day' ? undefined : day => {
            setCalendarDetails(null);
            openCalendarDay(day);
          }} />
      )}

      {inDualis && dualisLoggedIn && dualisProtection.offerOpen && <ConfirmDialog
        title="Dualis schützen?"
        message={<>
          <p>{Capacitor.getPlatform() === 'ios'
            ? 'Öffne Dualis mit Face ID, Touch ID oder deinem Gerätecode.'
            : 'Öffne Dualis mit Fingerabdruck, Gesichtserkennung oder deiner Gerätesperre.'}</p>
          {dualisProtection.message && <p role="status">{dualisProtection.message}</p>}
        </>}
        confirmLabel="Aktivieren" cancelLabel="Später" isDanger={false}
        confirmDisabled={dualisProtection.busy} cancelDisabled={dualisProtection.busy}
        onConfirm={() => void dualisProtection.authenticate(true)}
        onCancel={() => void dualisProtection.dismissOffer()} />}

      {support.open && <SupportDialog automatic={support.automatic} storePending={support.pending} products={support.products} busy={support.busy}
        onBusy={support.setBusy} onProducts={support.setProducts} onClose={support.close}
        onSupported={support.supported} />}

      {inSettings && supportPreview === 'widgets' && <WidgetPreview onClose={() => setSupportPreview(null)} />}
      {inSettings && supportPreview === 'icon' && <SupportIconPreview unlocked={support.goldUnlocked} onClose={() => setSupportPreview(null)} />}

      {studyNotice === settings.apiSelection?.course && <ConfirmDialog title="Wahlkurse & Gruppen auswählen?"
        message="Deine Wahlangebote sind noch nicht vollständig eingerichtet. Wähle deine Seminare, Übungen, Schwerpunkte oder Gruppe."
        confirmLabel="Jetzt auswählen" cancelLabel="Später" isDanger={false}
        onConfirm={() => {setStudyNotice(null);setOpenModules(true);setShowSettings(true);}}
        onCancel={() => setStudyNotice(null)} />}

      {/* In-App Bestätigungs-Dialog */}
      {calendarShareOpen && <CalendarShareDialog enabled={settings.calendarSyncEnabled}
        onBusyChange={setCalendarShareBusy}
        demo={Boolean(demoScreen) || showsReviewDemo}
        onClose={() => setCalendarShareOpen(false)} onRefresh={refresh}
        onEnable={() => applySettings({ ...settings, calendarSyncEnabled: true })}
        onDisable={() => applySettings({ ...settings, calendarSyncEnabled: false })} />}
      {actionEntry && inCalendar && <EventActions entry={actionEntry}
        mark={eventMarks?.[eventMarkKey(actionEntry, calendarProfileId)]}
        hidden={hiddenModuleKeys.has(scheduleModuleKey(actionEntry))}
        onClose={() => setActionEntry(null)}
        onMark={mark => {
          changeEventMark(actionEntry, mark);
          setActionEntry(null);
        }}
        onToggleModule={() => {
          setActionEntry(null);
          setConfirmModuleKey(scheduleModuleKey(actionEntry));
        }} />}

      {confirmModuleKey && (
        <ConfirmDialog
          title={settings.hiddenModules.includes(confirmModuleKey) ? 'Modul wieder einblenden?' : 'Modul ausblenden?'}
          message={
            settings.hiddenModules.includes(confirmModuleKey) ? (
              <>
                Möchtest du das Modul <strong>„{confirmModuleKey}“</strong> wieder im Stundenplan anzeigen?
              </>
            ) : (
              <>
                Möchtest du das Modul <strong>„{confirmModuleKey}“</strong> im Stundenplan ausblenden?
              </>
            )
          }
          confirmLabel={settings.hiddenModules.includes(confirmModuleKey) ? 'Einblenden' : 'Modul ausblenden'}
          isDanger={!settings.hiddenModules.includes(confirmModuleKey)}
          onConfirm={() => {
            toggleModuleKey(confirmModuleKey);
            setConfirmModuleKey(null);
          }}
          onCancel={() => setConfirmModuleKey(null)}
        />
      )}

      {/* Feste Bereichsnavigation unten */}
      {!nativeUI && <nav className="tabbar" aria-label="Bereich">
        <button
          className={`tabbar__item${inCalendar ? ' is-active' : ''}`}
          onClick={() => selectTab('calendar')}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          <span>Kalender</span>
        </button>
        {showFeed && <button type="button" className={`tabbar__item${inFeed ? ' is-active' : ''}`}
          aria-current={inFeed ? 'page' : undefined} onClick={() => selectTab('feed')}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8m-8 4h8m-8 4h5" />
          </svg><span>Feed</span>
        </button>}
        <button
          className={`tabbar__item${inDualis ? ' is-active' : ''}`}
          onClick={() => selectTab('dualis')}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 10 12 5 2 10l10 5 10-5Z" /><path d="M6 12v5c0 1 2.7 2.5 6 2.5s6-1.5 6-2.5v-5" />
          </svg>
          <span>Dualis</span>
        </button>
        {showMailTab && (
          <button
            className={`tabbar__item${inMail ? ' is-active' : ''}`}
            onClick={() => selectTab('mail')}
            aria-label={`${mailProvider?.label ?? siteConfig.label} Uni-Mail`}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" />
            </svg>
            <span>Mail</span>
          </button>
        )}

      </nav>}
    </div>
  );
}
