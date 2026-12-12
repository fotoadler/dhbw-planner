/**
 * Einstellungen als eigene vollwertige Seite (kein Popup-Sheet) —
 * mit allen Optionen: Rapla-Link, Kalenderansicht, Kalenderhöhe,
 * Mensa-Speiseplan, Benachrichtigungen, Vorlesungsmodule.
 */

import { useEffect, useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { USAGE_WINDOW_DAYS } from '../../functions/src/usageModel';
import { ModuleSelection } from '../features/study-options';
import type { ScheduleEntry } from '../types';
import { AppSettings } from '../store/preferences';
import { ScheduleModule } from '../schedule/modules';
import { selectionHaptic } from '../lib/haptics';
import { SupportSettingsSection, SupporterOptions } from '../support';
import { CALENDAR_VIEW_OPTIONS, mensaOptions, mensaValue, settingsLinks, settingsPatch, TEXT_SIZE_OPTIONS, THEME_OPTIONS, type CourseProfileOption } from './settingsControls';

interface Props {
  settings: AppSettings;
  availableModules: ScheduleModule[];
  updatedAt: Date | null;
  scheduleEntries?: ScheduleEntry[];
  openModules?: boolean;
  moduleCourseLabel?: string;
  loadingModuleCourse?: boolean;
  scope?: 'all' | 'modules' | 'support' | 'usage';
  usageAvailable?: boolean;
  dualisProtection?: {
    enabled: boolean | null;
    busy: boolean;
    message: string;
    authenticate(next: boolean): Promise<void>;
  };
  onChange: (next: AppSettings) => void;
  onClose?: () => void;
  profiles?: CourseProfileOption[];
  onSelectProfile?: (id: string) => void;
  onSelectModules?: (id: string) => void;
  onMakePrimary?: (id: string) => void;
  onRemoveProfile?: (id: string) => void;
  onChangeSource?: () => void;
  onSupport?: () => void;
  goldUnlocked?: boolean;
  onSupportRestored?: () => Promise<void>;
}

export function SettingsView({ settings, availableModules, updatedAt, onChange, onChangeSource, profiles = [], onSelectProfile, onSelectModules, onMakePrimary, onRemoveProfile, onSupport, goldUnlocked = false, onSupportRestored, scheduleEntries, openModules, moduleCourseLabel, loadingModuleCourse, scope = 'all', usageAvailable = false, dualisProtection }: Props) {
  const [link, setLink] = useState(settings.raplaLink);
  const [linkError, setLinkError] = useState(false);
  const [profileToRemove, setProfileToRemove] = useState<CourseProfileOption>();
  const removal = profiles.find(profile => profile.id === profileToRemove?.id && !profile.primary);
  useEffect(() => {
    setLink(settings.raplaLink);
    setLinkError(false);
  }, [settings.viewedProfileId, settings.raplaLink]);
  const set = (key: string, value: unknown) => {
    const patch = settingsPatch(settings, key, value);
    if (patch) onChange({ ...settings, ...patch });
    return Boolean(patch);
  };
  const saveLink = () => setLinkError(!set('raplaLink', link));
  const moduleSelection = (
    <ModuleSelection key={settings.apiSelection?.course ?? settings.raplaLink} settings={settings}
      modules={availableModules} entries={scheduleEntries} initiallyOpen={openModules || scope === 'modules'} onChange={onChange} />
  );
  const usageSetting = <section className="settings-block">
    <h3>Nutzungsstatistik</h3>
    <p className="settings-updated">Die App zählt Installationen anhand zufälliger Kennungen. Dazu meldet sie den gewählten DHBW-Standort, Studiengang und Kurs sowie Kanal-Abos. Die Auswertung fasst die letzten {USAGE_WINDOW_DAYS} Tage zusammen. Die Statistikmeldungen enthalten keine Namen oder E-Mail-Adressen.</p>
  </section>;

  if (scope === 'modules') return <div className="settings-page">
    <section className="settings-block">
      {moduleCourseLabel && <h2 className="settings-module-course">{moduleCourseLabel}</h2>}
      {loadingModuleCourse ? <p role="status">Stundenplan wird geladen …</p> : moduleSelection}
    </section>
  </div>;
  if (scope === 'support') return <div className="settings-page">{onSupport && <SupportSettingsSection onSupport={onSupport} goldUnlocked={goldUnlocked} />}</div>;
  if (scope === 'usage') return <div className="settings-page">{usageSetting}</div>;

  return (
    <div className="settings-page">
        {removal && <ConfirmDialog title="Profil löschen?" message={<p>„{removal.label}“ aus deinen Kursprofilen entfernen?</p>}
          confirmLabel="Löschen" isDanger onConfirm={() => {
            setProfileToRemove(undefined);
            onRemoveProfile?.(removal.id);
          }} onCancel={() => setProfileToRemove(undefined)} />}

        <section className="settings-group" aria-labelledby="settings-schedule-title">
          <h2 id="settings-schedule-title">Dein Stundenplan</h2>
          <div className="settings-group-body">
        <section className="settings-block">
          {profiles.length ? profiles.map(profile => (
            <div key={profile.id} className="settings-profile-group">
              <div className="settings-profile">
              <button type="button" className="sheet__row settings-profile-row" aria-pressed={profile.selected}
                onClick={() => onSelectProfile?.(profile.id)}>
                <span className="settings-course">{profile.label}</span>
                {(profile.primary || profile.selected) && (
                  <span className="sheet__value">
                    {profile.primary && 'Hauptprofil'}
                    {profile.selected && <span aria-hidden="true">{profile.primary ? ' · ' : ''}Ausgewählt</span>}
                  </span>
                )}
              </button>
              {!profile.primary && onMakePrimary && <button type="button" className="settings-profile-action"
                aria-label={profile.label + ' als Hauptprofil festlegen'} onClick={() => onMakePrimary(profile.id)}>
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7"
                  strokeLinejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.6l6.2-.9Z" /></svg>
              </button>}
              {!profile.primary && onRemoveProfile && <button type="button" className="settings-profile-action"
                aria-label={'Profil ' + profile.label + ' löschen'} onClick={() => setProfileToRemove(profile)}>
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7"
                  strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></svg>
              </button>}
              </div>
              {onSelectModules && <button type="button" className="settings-course-modules"
                aria-label={'Module auswählen für ' + profile.label} onClick={() => onSelectModules(profile.id)}>
                Module auswählen <span aria-hidden="true">›</span>
              </button>}
            </div>
          )) : (
            <div className="sheet__row">
              <span className="settings-course">{settings.scheduleSource === 'dhbw-api' && settings.apiSelection ? settings.apiSelection.course : 'Dein Rapla-Kalender'}</span>
              <strong className="sheet__value">
                {settings.scheduleSource === 'dhbw-api' && settings.apiSelection ? 'DHBW' : 'Rapla'}
              </strong>
            </div>
          )}
          <button
            className="sheet__textbtn"
            onClick={() => onChangeSource ? onChangeSource() : onChange({
              ...settings,
              raplaLink: '',
              rapla: null,
              apiSelection: null,
              scheduleSource: 'rapla',
              hiddenModules: [],
            })}
          >
            {onChangeSource ? 'Kurs hinzufügen' : 'Stundenplan ändern'}
          </button>
        </section>

        {settings.scheduleSource === 'rapla' && (
          <details className="settings-block settings-source-details">
            <summary>Rapla-Link bearbeiten</summary>
            <label className="sheet__label" htmlFor="rapla-link">
              Rapla-Link
            </label>
            <input
              id="rapla-link"
              className="sheet__input"
              type="url"
              value={link}
              spellCheck={false}
              autoCapitalize="off"
              onChange={(e) => setLink(e.target.value)}
            />
            {linkError && <p className="setup__error">Link ungültig — „user“/„file“ oder „key“/„salt“ fehlen.</p>}
            {link !== settings.raplaLink && (
              <button className="sheet__save" onClick={saveLink}>
                Link übernehmen
              </button>
            )}
          </details>
        )}

        {!profiles.length && <section className="settings-block">
          {moduleSelection}
        </section>}

        {updatedAt && (
          <p className="settings-updated">
            Stundenplan aktualisiert:{' '}
            {updatedAt.toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' })}
          </p>
        )}

          </div>
        </section>
        <section className="settings-group" aria-labelledby="settings-general-title">
          <h2 id="settings-general-title">Allgemein</h2>
          <div className="settings-group-body">
        <section className="settings-block">
          <div className="sheet__row">
            <div>
              <span>Design</span>
            </div>
            <select
              className="sheet__theme-select"
              value={settings.themeMode}
              aria-label="Darstellung auswählen"
              onChange={(event) => set('themeMode', event.target.value)}
            >
              {THEME_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
          <div className="sheet__row">
            <label htmlFor="planner-text-size">Schriftgröße</label>
            <select id="planner-text-size" value={settings.textSize} onChange={event => set('textSize', event.target.value)}>
              {TEXT_SIZE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
        </section>

        <section className="settings-block">
          <div className="sheet__row">
            <div>
              <span>Kalenderstart</span>
            </div>
            <select
              value={settings.defaultCalendarView}
              aria-label="Standardansicht auswählen"
              onChange={(event) => {
                selectionHaptic();
                set('defaultCalendarView', event.target.value);
              }}
            >
              {CALENDAR_VIEW_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
          <label className="sheet__row">
            <span>Online-Termine farblich markieren</span>
            <input type="checkbox" role="switch" checked={settings.highlightOnlineEvents === true}
              onChange={(event) => set('highlightOnlineEvents', event.target.checked)} />
          </label>
        </section>

        <section className="settings-block">
          <div className="sheet__row">
            <span>Mensa-Speiseplan</span>
            <select
              aria-label="Mensa-Speiseplan"
              value={mensaValue(settings)}
              onChange={(event) => {
                selectionHaptic();
                set('mensa', event.target.value);
              }}
            >
              {mensaOptions(settings).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
        </section>

        {dualisProtection && dualisProtection.enabled !== null && <section className="settings-block">
          <label className="sheet__row">
            <span>Dualis mit Gerätesperre schützen</span>
            <input type="checkbox" role="switch" checked={dualisProtection.enabled} disabled={dualisProtection.busy}
              onChange={event => void dualisProtection.authenticate(event.target.checked)} />
          </label>
          {dualisProtection.message && <p role="status">{dualisProtection.message}</p>}
        </section>}
        {usageAvailable && usageSetting}
          </div>
        </section>
        <section className="settings-group" aria-labelledby="settings-notifications-title">
          <h2 id="settings-notifications-title">Mitteilungen</h2>
          <div className="settings-group-body">
        <section className="settings-block">
          <div className="sheet__row">
            <label htmlFor="setting-morning">Tagesübersicht am Morgen</label>
            <input
              type="checkbox"
              role="switch"
              id="setting-morning"
              checked={settings.morningEnabled}
              onChange={(e) => set('morningEnabled', e.target.checked)}
            />
          </div>
          {settings.morningEnabled && (
            <div className="sheet__row sheet__row--sub">
              <label htmlFor="setting-morning-time">Uhrzeit</label>
              <input
                id="setting-morning-time"
                type="time"
                value={settings.morningTime}
                onChange={(e) => set('morningTime', e.target.value)}
              />
            </div>
          )}

          <div className="sheet__row">
            <label htmlFor="setting-live">Live-Aktivität</label>
            <input
              type="checkbox"
              role="switch"
              id="setting-live"
              checked={settings.liveEnabled}
              onChange={(e) => set('liveEnabled', e.target.checked)}
            />
          </div>

          <div className="sheet__row">
            <label htmlFor="setting-reminder">Vorlesungserinnerung</label>
            <input
              type="checkbox"
              role="switch"
              id="setting-reminder"
              checked={settings.reminderEnabled}
              onChange={(e) => set('reminderEnabled', e.target.checked)}
            />
          </div>
          {settings.reminderEnabled && (
            <div className="sheet__row sheet__row--sub">
              <label htmlFor="setting-reminder-minutes">Minuten vorher</label>
              <input
                id="setting-reminder-minutes"
                type="number"
                min={1}
                max={120}
                value={settings.reminderMinutes}
                onChange={(e) => set('reminderMinutes', e.target.value)}
              />
            </div>
          )}
        </section>

          </div>
        </section>

        {onSupport && <SupportSettingsSection onSupport={onSupport} goldUnlocked={goldUnlocked} />}
        {onSupportRestored && <SupporterOptions onRestored={onSupportRestored} />}

        <section className="sheet__section sheet__feedback">
          <span>App-Feedback</span>
          <p className="sheet__note">Ideen, Fehler oder Hinweise direkt an den Entwickler senden.</p>
          <a className="setup__button sheet__feedback-button" href={settingsLinks.feedback}>
            Feedback senden <span aria-hidden="true">✉</span>
          </a>
          <div className="sheet__opensource">
            <p>DHBW Planner ist Open Source – schau dir den Code an oder entwickle mit.</p>
            <a
              className="setup__button sheet__feedback-button sheet__opensource-button"
              href={settingsLinks.github}
              target="_blank"
              rel="noreferrer"
            >
              Projekt auf GitHub öffnen <span aria-hidden="true">↗</span>
            </a>
            <p className="sheet__support"><a href={settingsLinks.privacy} target="_blank" rel="noreferrer">Datenschutz</a></p>
            <p className="sheet__support">
              Mit freundlicher Unterstützung von{' '}
              <a href={settingsLinks.partner} target="_blank" rel="noreferrer">dhbw.app</a>
            </p>
          </div>
        </section>
    </div>
  );
}
