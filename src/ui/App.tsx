import { useAppReview } from '../review/useAppReview';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { applyTheme, isThemeMode, readThemeHint, systemTheme, type ResolvedTheme } from '../lib/theme';
import { useBackButton } from './useBackButton';
import { resolveBackAction, type CalendarView, type DualisPage, type Section } from './backNavigation';
import { useSchedule } from './useSchedule';
import { useViewedSchedule } from './useViewedSchedule';
import { CourseProfiles } from './CourseProfiles';
import { addCourseProfile, makePrimaryProfile, profileFromSettings, removeCourseProfile, settingsForProfile, withCourseProfiles } from '../store/courseProfiles';
import type { AppSettings } from '../store/preferences';
import { useCurrentTime } from './useCurrentTime';
import { isWeekendDay, isCurrentWeekendWeek } from './weekLayout';
import { useMensa } from './useMensa';
import { useDualis } from './useDualis';
import { SetupWizard } from './SetupWizard';
import { StudyPlanSetup, useStudyOptions } from '../features/study-options';
import { LOADING_MODULES, NativeModuleSelection, type NativeModuleActions, type NativeModulesModel } from '../features/study-options/components/NativeModuleSelection';
import { WeekStrip } from './WeekStrip';
import { DayView } from './DayView';
import { WeekView } from './WeekView';
import { MonthView } from './MonthView';
import { monthTitle, monthWeekKeys, shiftMonth } from './monthLayout';
import { WeekEventSheet } from './WeekEventSheet';
import type { ScheduleEntry } from '../types';
import { CourseView } from './CourseView';
import { SettingsView } from './SettingsView';
import { settingsPatch } from './settingsControls';
import { settingsPresentation, useNativePlannerUI, type PlannerTab } from './useNativePlannerUI';
import { hasSupportPreview, subscribeToSupportPreview } from '../support/previewNavigation';
import { useSupportPurchaseRestore } from '../support/ui/SupporterOptions';
import { selectionHaptic } from '../lib/haptics';
import { DualisView } from './DualisView';
import { MailView } from './MailView';
import { ConfirmDialog } from './ConfirmDialog';
import { CalendarShareDialog } from './CalendarShareDialog';
import { SupportDialog, SupportIconPreview, WidgetPreview, useSupport, closeSupportPreview } from '../support';
import { useWidgets, widgetSnapshot, widgetCourseLabel } from '../widgets';
import { mailProviderForSite } from '../mail/providers';
import { siteConfigurationFor } from '../dhbw/siteConfiguration';
import { blockKey } from './courseBlocks';
import { filterScheduleEntries, listScheduleModules } from '../schedule/modules';
import { ensureExactAlarmPermission, ensurePermission } from '../notifications/scheduler';
import { APP_STORE_DEMO_DAY, appStoreDemoScreen } from '../demo/appStoreDemo';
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

export function App() {
  const demoScreen = appStoreDemoScreen();
  const mainSchedule = useSchedule();
  const primarySettings = mainSchedule.settings ? withCourseProfiles(mainSchedule.settings) : null;
  const profile = primarySettings?.courseProfiles?.find(p => p.id === primarySettings.viewedProfileId);
  const browsing = Boolean(profile && profile.id !== primarySettings?.primaryProfileId && !demoScreen && !mainSchedule.isReviewDemo);
  const viewedSchedule = useViewedSchedule(browsing ? profile : undefined);
  const settings = browsing && primarySettings && profile ? settingsForProfile(primarySettings, profile) : primarySettings;
  const { entries, allEntries, availableModules, updatedAt, refreshing, offline, refresh, ensureWeek } = browsing ? viewedSchedule : mainSchedule;
  const isReviewDemo = mainSchedule.isReviewDemo;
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
  const mensaTarget = settings?.mensaAuto && settings.apiSelection ? settings.apiSelection.site : settings?.mensa ?? 'RV';
  const dining = useMensa(
    mensaTarget,
    (settings?.mensaEnabled ?? true) && Boolean(settings?.rapla || settings?.apiSelection),
  );
  const dualis = useDualis(primarySettings?.apiSelection?.site);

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
  const [confirmModuleKey, setConfirmModuleKey] = useState<string | null>(null);
  const [calendarDetails, setCalendarDetails] = useState<CalendarDetails | null>(null);

  const activeCalendarView = calendarView ?? settings?.defaultCalendarView ?? 'day';
  const mailProvider = mailProviderForSite(primarySettings?.apiSelection?.site);
  const siteConfig = siteConfigurationFor(primarySettings?.apiSelection?.site);
  const showMailTab = Boolean(primarySettings?.apiSelection?.site);

  const inSettings = section === 'settings' || showSettings;
  const inCalendar = section === 'calendar' && !inSettings;
  const inDualis = section === 'dualis' && !inSettings;
  const inMail = section === 'mail' && !inSettings;
  const support = useSupport(Boolean(settings) && !demoScreen && !isReviewDemo,
    Boolean(settings?.rapla || settings?.apiSelection),
    inCalendar && Boolean(updatedAt) && !refreshing && !offline && !addingCourse && !pendingCourse &&
    !managingCourses && !calendarShareOpen && !studyNotice && !calendarDetails && !selectedBlockKey && !confirmModuleKey &&
    !(hasStudyOptions && settings?.apiSelection?.optionsConfiguredKey !== hasStudyOptions && settings?.apiSelection?.optionsNoticeKey !== hasStudyOptions));

  const restorePurchase = useSupportPurchaseRestore(support.supported);
  const configured = Boolean(settings?.rapla || (settings?.scheduleSource === 'dhbw-api' && settings.apiSelection));
  const settingsScope = nativeSettingsDetail ?? (openModules ? 'modules' : null);
  const showTabBar = configured && !addingCourse && !pendingCourse;
  const previewOpen = useSyncExternalStore(subscribeToSupportPreview, hasSupportPreview);
  const interactionBlocked = support.open || Boolean(calendarShareOpen || calendarDetails || studyNotice || confirmModuleKey);
  const iosModuleScope = Capacitor.getPlatform() === 'ios' && inSettings && settingsScope === 'modules' && !interactionBlocked;

  const selectTab = (tab: PlannerTab) => {
    setNativeSettingsDetail(null);
    setSupportPreview(null);
    setShowSettings(false);
    setSection(tab);
  };
  const closeSettings = () => {
    if (supportPreview) {
      setSupportPreview(null);
      return;
    }
    if (nativeSettingsDetail) {
      setNativeSettingsDetail(null);
      return;
    }
    setOpenModules(false);
    setNativeRaplaError(false);
    setShowSettings(false);
    if (section === 'settings') setSection('calendar');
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
    setNativeSettingsDetail(null); setSupportPreview(null); setOpenModules(false);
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
    if (support.open) { support.close(); return true; }
    if (pendingCourse) { setPendingCourse(null); return true; }
    if (studyNotice) { setStudyNotice(null); return true; }
    if (addingCourse) { setAddingCourse(false); return true; }
    if (managingCourses) { setManagingCourses(false); return true; }
    if (calendarShareOpen) { if (!calendarShareBusy) setCalendarShareOpen(false); return true; }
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
  useEffect(() => { setCalendarDetails(null); }, [monday, selectedDay.slice(0, 7), section, activeCalendarView, inSettings]);
  const todayMonday = ymdKey(mondayOfYmd(parseYmdKey(today)));
  const selectedMonth = selectedDay.slice(0, 7);
  useEffect(() => {
    if (!inCalendar || activeCalendarView !== 'month') return;
    // Rapla loads individual weeks, including the neighbouring days in the grid.
    // ensureWeek deduplicates requests and is a no-op for the full-course API.
    for (const key of monthWeekKeys(`${selectedMonth}-01`)) void ensureWeek(key);
  }, [selectedMonth, inCalendar, activeCalendarView, ensureWeek, settings?.rapla, settings?.apiSelection]);
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => ymdKey(addDaysYmd(parseYmdKey(monday), i))),
    [monday],
  );

  const displayEntries = showHiddenModules ? filterScheduleEntries(allEntries, [], settings?.apiSelection) : entries;

  const busyDays = useMemo(() => new Set(displayEntries.map((e) => berlinDayKey(e.start))), [displayEntries]);
  const scheduledDays = useMemo(() => new Set(filterScheduleEntries(allEntries, [], settings?.apiSelection).map((e) => berlinDayKey(e.start))), [allEntries, settings?.apiSelection]);
  const dayEntries = useMemo(
    () => displayEntries.filter((e) => berlinDayKey(e.start) === selectedDay),
    [displayEntries, selectedDay],
  );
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

  const nativeUI = useNativePlannerUI({
    theme: settings?.themeMode ?? 'auto',
    header: showTabBar ? {
      title, subtitle, back: Boolean(inSettings || (inCalendar && selectedBlock)), today: showTodayBtn,
      share: Boolean(inCalendar && !selectedBlock), showSettings: !inSettings,
      hiddenModules: inCalendar && !selectedBlock && settings?.hiddenModules.length
        ? { count: settings.hiddenModules.length, showing: showHiddenModules } : undefined,
      profiles: inCalendar && !selectedBlock && !demoScreen && !isReviewDemo && primarySettings
        ? primarySettings.courseProfiles?.map((profile) => ({
          id: profile.id,
          label: profile.apiSelection?.course ?? profile.rapla?.file ?? 'Rapla',
          primary: profile.id === primarySettings.primaryProfileId,
          selected: profile.id === (primarySettings.viewedProfileId ?? primarySettings.primaryProfileId),
        })) : undefined,
    } : null,
    tabs: {
      selected: section === 'settings' || inSettings ? null : section,
      visible: showTabBar,
      mailLabel: showMailTab ? `${mailProvider?.label ?? siteConfig.label} Uni-Mail` : undefined,
      blocked: interactionBlocked || Boolean(supportPreview) || previewOpen,
    },
    settings: settings && showTabBar && inSettings && (!settingsScope || iosModuleScope) && !interactionBlocked ? {
      ...settingsPresentation(settings, updatedAt),
      raplaError: nativeRaplaError,
      restoreBusy: restorePurchase.busy,
      restoreMessage: restorePurchase.message,
    } : null,
    modules: iosModuleScope ? nativeModulesModel ?? LOADING_MODULES : null,
    settingsPreviewVisible: Boolean(inSettings && supportPreview),
  }, ({ action, value }) => {
    if (action === 'tab' && (value === 'calendar' || value === 'dualis' || (value === 'mail' && showMailTab))) {
      if (!interactionBlocked && showTabBar) selectTab(value);
      return;
    }
    if (!settings || !showTabBar) return;
    switch (action) {
      case 'openSettings': if (!interactionBlocked) openSettings(); return;
      case 'headerBack':
        if (inSettings) closeSettings();
        else setSelectedBlockKey(null);
        return;
      case 'today': selectDay(today); return;
      case 'toggleHiddenModules': setShowHiddenModules((previous) => !previous); return;
      case 'shareCalendar': setCalendarShareOpen(true); return;
      case 'addCourse': setAddingCourse(true); return;
      case 'viewProfile':
      case 'makePrimary':
      case 'removeProfile':
        if (primarySettings?.courseProfiles?.some((profile) => profile.id === value) && typeof value === 'string') {
          const next = action === 'viewProfile' ? { ...primarySettings, viewedProfileId: value }
            : action === 'makePrimary' ? makePrimaryProfile(primarySettings, value)
            : removeCourseProfile(primarySettings, value);
          void mainSchedule.applySettings(next);
        }
        return;
    }
    if (!inSettings) return;
    switch (action) {
      case 'closeSettings': closeSettings(); return;
      case 'modules': setNativeSettingsDetail('modules'); return;
      case 'supportDetails': setNativeSettingsDetail('support'); return;
      case 'supportWidgets': setSupportPreview('widgets'); return;
      case 'supportIcon': setSupportPreview('icon'); return;
      case 'support': support.show(); return;
      case 'restore': void restorePurchase.restore(); return;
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

  const isVisiblePlanDay = (day: string): boolean => {
    return !isWeekendDay(day) || isCurrentWeekendWeek(day, today) || scheduledDays.has(day);
  };

  const selectDay = (day: string) => {
    setSelectedBlockKey(null);
    setSelectedDay(day);
    void ensureWeek(ymdKey(mondayOfYmd(parseYmdKey(day))));
  };

  const shiftDay = (delta: 1 | -1) => {
    let next = parseYmdKey(selectedDay);
    for (let i = 0; i < 7; i++) {
      next = addDaysYmd(next, delta);
      const key = ymdKey(next);
      if (isVisiblePlanDay(key)) {
        selectDay(key);
        return;
      }
    }
  };

  const showNextWeek = () => {
    const nextMonday = ymdKey(addDaysYmd(parseYmdKey(monday), 7));
    selectDay(nextMonday);
    setCalendarView('week');
  };

  const openSettings = () => {
    setNativeSettingsDetail(null);
    setSupportPreview(null);
    setNativeRaplaError(false);
    setSection('settings');
    setShowSettings(true);
  };

  return (
    <div className={`app${nativeUI ? ' app--native-tabs' : ''}`}>
      {!nativeUI && <header className="app__header">
        <div className="app__date">
          {((inCalendar && selectedBlock) || inSettings) && (
            <button
              className="app__backbtn"
              aria-label={inSettings ? 'Zurück zum Kalender' : 'Zurück zum Kalender'}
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
                  onAdd={() => setAddingCourse(true)} managing={managingCourses} onManage={setManagingCourses} />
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
          {!inSettings && (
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

      {/* Kontextueller Segment-Umschalter für die Unteransicht */}
      {inCalendar && !selectedBlock && (
        <div className={`app__viewbar${offline ? ' is-offline' : ''}`}>
          {offline && (
            <div className="app__offline" aria-label="Offline - gespeicherter Stand wird angezeigt.">Offline</div>
          )}
          <nav className="segmented segmented--top" aria-label="Kalenderansicht">
            <button className={activeCalendarView === 'day' ? 'is-active' : ''} onClick={() => setCalendarView('day')}>
              Tag
            </button>
            <button className={activeCalendarView === 'week' ? 'is-active' : ''} onClick={() => setCalendarView('week')}>
              Woche
            </button>
            <button className={activeCalendarView === 'month' ? 'is-active' : ''} onClick={() => setCalendarView('month')}>
              Monat
            </button>
          </nav>
        </div>
      )}
      {inDualis && dualisLoggedIn && (
        <div className="dualis__subnav">
          <nav className="segmented" aria-label="Dualis-Ansicht">
            <button className={dualisPage === 'overview' ? 'is-active' : ''} onClick={() => setDualisPage('overview')}>
              Übersicht
            </button>
            <button className={dualisPage === 'exams' ? 'is-active' : ''} onClick={() => setDualisPage('exams')}>
              Prüfungen
            </button>
          </nav>
          <button className="iconbtn dualis__logoutbtn" aria-label="Abmelden" onClick={() => void dualis.logout()}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5" />
              <path d="M21 12H9" />
            </svg>
          </button>
        </div>
      )}

      {/* Inhalt */}
      {inSettings ? (
        nativeUI && iosModuleScope ? <NativeModuleSelection
          key={settings.apiSelection?.course ?? settings.raplaLink}
          ref={nativeModuleActions}
          settings={settings}
          modules={availableModules}
          entries={allEntries}
          onChange={applySettingsViewChange}
          onModel={setNativeModulesModel}
        /> : (!nativeUI || settingsScope || support.open) && <SettingsView
          scope={nativeUI ? settingsScope ?? 'all' : 'all'}
          onSupport={support.show}
          goldUnlocked={support.goldUnlocked}
          onSupportRestored={support.supported}
          settings={settings}
          availableModules={availableModules}
          scheduleEntries={allEntries}
          openModules={openModules}
          updatedAt={updatedAt}
          onChange={applySettingsViewChange}
          onChangeSource={() => setAddingCourse(true)}
          onClose={closeSettings}
        />
      ) : inMail ? (
        <MailView site={primarySettings?.apiSelection?.site ?? ''} nativeNavigation={nativeUI} />
      ) : inCalendar && selectedBlock ? (
        <CourseView
          entries={blockEntries}
          today={today}
          onOpenDay={(day) => {
            selectDay(day);
            setCalendarView('day');
          }}
          onBack={() => setSelectedBlockKey(null)}
        />
      ) : inCalendar && activeCalendarView === 'day' ? (
        <>
          <WeekStrip
            monday={monday}
            selected={selectedDay}
            today={today}
            busyDays={busyDays}
            scheduledDays={scheduledDays}
            onSelect={selectDay}
            onWeekChange={(newMonday) => selectDay(newMonday)}
          />
          <DayView
            entries={dayEntries}
            hiddenModuleKeys={new Set(settings.hiddenModules)}
            onToggleModule={(mKey) => setConfirmModuleKey(mKey)}
            dining={settings.mensaEnabled ? {
              ...dining,
              selectedDay,
              homeSite: settings.apiSelection?.site,
              onSelectSite: (site) => void applySettings({
                ...settings,
                mensaEnabled: true,
                mensaAuto: false,
                mensa: site,
              }),
            } : null}
            onSelectEntry={(entry) => setSelectedBlockKey(blockKey(entry))}
            onSwipeDay={shiftDay}
            selectedDay={selectedDay}
            onShowNextWeek={showNextWeek}
            onRefresh={refresh}
            refreshing={refreshing}
          />
        </>
      ) : inCalendar && activeCalendarView === 'month' ? (
        <MonthView selectedDay={selectedDay} today={today} entriesByDay={entriesByDay}
          onSelectDay={(day) => setCalendarDetails({ day, scope: 'day' })}
          onShiftMonth={(delta) => selectDay(shiftMonth(selectedDay, delta))} />
      ) : inCalendar ? (
        <WeekView
          weekDays={weekDays}
          entriesByDay={entriesByDay}
          today={today}
          hourHeight={settings.calendarHourHeight}
          now={now}
          scheduledDays={scheduledDays}
          hiddenModuleKeys={new Set(settings.hiddenModules)}
          onToggleModule={(mKey) => setConfirmModuleKey(mKey)}
          onHourHeightChange={(newHeight) => void applySettings({ ...settings, calendarHourHeight: newHeight })}
          onOpenDay={(day) => {
            selectDay(day);
            setCalendarView('day');
          }}
          onSelectEntries={(day, selectedEntries) => setCalendarDetails({ day, scope: 'selection', entries: selectedEntries })}
          onSwipeWeek={(delta) => selectDay(ymdKey(addDaysYmd(parseYmdKey(monday), delta * 7)))}
        />
      ) : (
        <DualisView dualis={dualis} site={primarySettings?.apiSelection?.site} page={dualisPage} />
      )}

      {calendarDetails && inCalendar && (activeCalendarView === 'week' || activeCalendarView === 'month') && (
        <WeekEventSheet day={calendarDetails.day} scope={calendarDetails.scope}
          onToggleModule={setConfirmModuleKey} hiddenModuleKeys={new Set(settings.hiddenModules)}
          entries={calendarDetails.scope === 'day' ? entriesByDay[calendarDetails.day] ?? [] : calendarDetails.entries}
          onClose={() => setCalendarDetails(null)}
          onOpenDay={(day) => { setCalendarDetails(null); selectDay(day); setCalendarView('day'); }} />
      )}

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
