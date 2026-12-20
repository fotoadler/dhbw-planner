import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { MultiFactorResolver } from 'firebase/auth';
import { CAMPUS_NAMES, normalizeProfileHandle, POST_REPORT_REASONS, PROFILE_HANDLE_PATTERN, type Campus, type CampusSelection, type CourseChoice, type FeedCourse, type Photo, type Post, type Profile } from './shared/model';
import { campusLabel, dateTime, eventInput, eventInstant, normalizeProfileWebsite } from './presentation';
import { feedCall, feedError, uploadFeedPhoto } from './client';
import { FeedGallery, FeedIcon, ProfileAvatar } from './FeedCards';
import { feedMediaUrl } from './config';
import { FeedCoursePicker } from './FeedCoursePicker';
import { CourseProofField, encodeCourseProof } from './CourseProofField';
import { PushPreview } from './PushPreview';
import { normalizePushText, PUSH_TEASER_LIMIT, pushTextLength } from './shared/pushPreview';
import type { CampusFeedAccount } from './useCampusFeed';
import { ChannelPhaseField } from './ChannelPhase';
import { offerPasswordSave } from './nativeFeedAccount';
import './courseTargets.css';
import './feedFormFields.css';

export function FeedMessage({ text, error = false }: { text: string; error?: boolean }) {
  if (!text) return null;
  return error ? <p className="feed-error" role="alert">{text}</p> : <FeedStatus key={text} text={text} />;
}

function FeedStatus({ text }: { text: string }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 10_000);
    return () => window.clearTimeout(timer);
  }, []);
  return visible ? <div className="feed-status">
    <span role="status">{text}</span>
    <button className="feed-icon" type="button" aria-label="Statusmeldung schließen" onClick={() => setVisible(false)}><FeedIcon kind="close" /></button>
  </div> : null;
}

export function useFeedAction() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  async function perform(task: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try { await task(); } catch (cause) { setError(feedError(cause)); }
    finally { pending.current = false; setBusy(false); }
  }
  return { busy, error, setError, perform };
}

function named(form: HTMLFormElement, field: string) {
  return String(new FormData(form).get(field) ?? '').trim();
}

export function CampusPicker({ value, onChange, expanded = false }: {
  value: CampusSelection; onChange: (next: CampusSelection) => void; expanded?: boolean;
}) {
  return <details className="feed-campus" open={expanded || undefined}>
    <summary><strong>Standorte</strong><small>{campusLabel(value) || 'Auswählen'}</small></summary>
    <label><input type="checkbox" checked={value === 'all'} onChange={event => onChange(event.target.checked ? 'all' : [])} />Alle Standorte</label>
    <div className="feed-campus-grid">{Object.entries(CAMPUS_NAMES).map(([key, label]) => {
      const campus = key as Campus;
      const checked = value !== 'all' && value.includes(campus);
      return <label key={key}><input type="checkbox" checked={checked} onChange={event => {
        const chosen = value === 'all' ? [] : value;
        onChange(event.target.checked ? [...chosen, campus] : chosen.filter(item => item !== campus));
      }} />{label}</label>;
    })}</div>
  </details>;
}

export function ApplyForm({ account, initial, onDone, mode }: {
  account: CampusFeedAccount; initial?: Campus; onDone: () => void; mode?: 'profile' | 'courses';
}) {
  const [campuses, setCampuses] = useState<CampusSelection>(initial ? [initial] : []);
  const namingGuideId = useId();
  const namingGuide = useRef<HTMLDetailsElement>(null);
  const [secretarySelected, setSecretary] = useState(false);
  const secretary = mode ? mode === 'courses' : secretarySelected;
  const [courses, setCourses] = useState<CourseChoice[]>([]);
  const [proof, setProof] = useState<File>();
  const requestId = useRef('profile-' + crypto.getRandomValues(new Uint32Array(4)).join('-'));
  const action = useFeedAction();
  const existing = !!account.identity && !account.identity.anonymous;
  const proofAvailable = existing && account.identity?.verified === true;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (mode === 'courses' && !new FormData(form).has('secretariat')) {
      action.setError('Bitte bestätigen Sie Ihre Tätigkeit im Sekretariat.');
      return;
    }
    if (secretary && !courses.length) { action.setError('Bitte wählen Sie mindestens einen Kurs aus, den Sie betreuen.'); return; }
    if (!secretary && !campuses.length) { action.setError('Wähle mindestens einen Standort aus.'); return; }
    const data = { name: named(form, 'name'), reason: named(form, 'reason'), campuses };
    const phase = named(form, 'phase').toUpperCase();
    const email = named(form, 'email');
    const password = String(new FormData(form).get('password') ?? '');
    if (!data.name || !data.reason) { action.setError(secretary ? 'Bitte geben Sie Ihren Namen und eine Begründung an.' : 'Ergänze Kanalname und Begründung.'); return; }
    void action.perform(async () => {
      const auth = await import('./firebase');
      const owner = existing ? account.identity : await auth.upgradeAccount(email, password);
      const attachment = proofAvailable && proof ? await encodeCourseProof(proof) : undefined;
      if (secretary) await feedCall('applyCourses', { name: data.name, reason: data.reason, courses,
        proof: attachment });
      else await feedCall('apply', { ...data, id: requestId.current, phase: phase || undefined, proof: attachment });
      await account.refresh();
      if (owner && (!existing || !account.identity?.verified)) await account.sendVerification(owner.uid);
      onDone();
    });
  };
  return <form className="feed-panel feed-form" onSubmit={submit}><fieldset disabled={action.busy}>
    {!mode && <label className="feed-switch-row"><span>Ich betreue Kurse im Sekretariat</span>
      <input className="feed-switch" type="checkbox" role="switch" checked={secretary} onChange={event => setSecretary(event.target.checked)} />
    </label>}
    {mode === 'courses' && <label className="team-check">
      <input type="checkbox" name="secretariat" required />
      Ich betreue Kurse im Sekretariat und möchte Mitteilungen an diese Kurse senden.
    </label>}
    {secretary ? <label>Vor- und Nachname
      <input name="name" required maxLength={48} autoComplete="name"
        defaultValue={account.viewer?.courseAuthorName ?? account.identity?.displayName ?? ''} />
    </label> : <>
      <div className="feed-channel-name">
        <label>Kanalname
          <input name="name" required maxLength={48} autoComplete="organization" aria-describedby={namingGuideId}
            placeholder={'StuV ' + (campuses !== 'all' && campuses[0] ? CAMPUS_NAMES[campuses[0]] : 'Ravensburg')}
            onFocus={() => { if (namingGuide.current) namingGuide.current.open = true; }} />
        </label>
        <details className="feed-naming-guide" ref={namingGuide}>
          <summary>Standort im Kanalnamen angeben</summary>
          <p id={namingGuideId}>Nenne den Standort im Kanalnamen, etwa „StuV Ravensburg“ oder „Volleyball Ravensburg“. Gilt der Kanal nur für eine Phase, trage den Buchstaben ins Phasenfeld ein. Er erscheint neben dem Namen.</p>
        </details>
      </div>
      <ChannelPhaseField />
    </>}
    {(!mode || !existing) && <label>Kontakt-E-Mail<input name="email" type="email" disabled={existing} required defaultValue={account.identity?.email ?? ''} autoComplete="email" maxLength={254} /></label>}
    {!existing && <label>Passwort<input name="password" type="password" minLength={8} autoComplete="new-password" required /></label>}
    {secretary ? <FeedCoursePicker initial={initial} value={courses} onChange={setCourses} />
      : <CampusPicker value={campuses} onChange={setCampuses} expanded={!mode && !initial} />}
    <label>{secretary ? 'Wie lässt sich Ihre Zuständigkeit für die ausgewählten Kurse bestätigen?' : 'Wer seid ihr und wofür braucht ihr den Kanal?'}
      <textarea name="reason" required maxLength={500} rows={3} />
    </label>
    <CourseProofField available={proofAvailable} file={proof} onChange={setProof} />
    {!secretary && <p className="feed-muted">Die Begründung ist nur für die Plattformverwaltung sichtbar.</p>}
    <FeedMessage text={action.error} error />
    <button className="feed-button feed-primary" type="submit">{action.busy ? 'Wird beantragt …' : secretary ? 'Schreibrechte beantragen' : mode ? 'Antrag senden' : 'Kanal beantragen'}</button>
  </fieldset></form>;
}

export function RegisterForm({ account, onDone }: { account: CampusFeedAccount; onDone: () => void }) {
  const action = useFeedAction();
  return <form className="feed-panel feed-form" onSubmit={event => {
    event.preventDefault();
    const form = event.currentTarget;
    const email = named(form, 'email');
    const password = String(new FormData(form).get('password') ?? '');
    void action.perform(async () => {
      const auth = await import('./firebase');
      const owner = await auth.upgradeAccount(email, password);
      void account.sendVerification(owner.uid);
      void account.refresh();
      onDone();
      offerPasswordSave(email, password);
    });
  }}><fieldset disabled={action.busy}>
    <p className="feed-muted">Erstelle ein Konto, um einen eigenen Kanal zu beantragen oder in einem bestehenden Kanal mitzuwirken.</p>
    <label>E-Mail-Adresse<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
    <label>Passwort<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
    <FeedMessage text={action.error} error />
    <button type="submit" className="feed-button feed-primary">Konto erstellen</button>
  </fieldset></form>;
}

export function LoginForm({ account, onDone }: { account: CampusFeedAccount; onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [factor, setFactor] = useState<MultiFactorResolver | null>(null);
  const action = useFeedAction();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const password = String(new FormData(form).get('password') ?? '');
    const code = named(form, 'code');
    void action.perform(async () => {
      const auth = await import('./firebase');
      if (factor) await auth.finishTotp(factor, code);
      else {
        const challenge = await auth.accountLogin(email.trim(), password);
        if (challenge) { setFactor(challenge); return; }
      }
      await account.refresh();
      onDone();
    });
  };
  return <form className="feed-panel feed-form" onSubmit={submit}><fieldset disabled={action.busy}>
    {factor ? <label>Code aus deiner Authenticator-App<input name="code" autoComplete="one-time-code" inputMode="numeric" required /></label> : <>
      <label>E-Mail-Adresse<input name="email" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} /></label>
      <label>Passwort<input name="password" type="password" required autoComplete="current-password" /></label>
    </>}
    <FeedMessage text={action.error} error /><FeedMessage text={note} />
    <button className="feed-button feed-primary" type="submit">{factor ? 'Code bestätigen' : 'Anmelden'}</button>
    {!factor && <button className="feed-button" type="button" onClick={() => {
      if (!email.trim()) { action.setError('Gib zuerst deine E-Mail-Adresse ein.'); return; }
      void action.perform(async () => {
        await (await import('./firebase')).accountReset(email.trim());
        setNote('Falls ein Konto zu dieser Adresse gehört, erhältst du einen Link.');
      });
    }}>Passwort vergessen?</button>}
  </fieldset></form>;
}

export function ChangePasswordForm() {
  const action = useFeedAction();
  const [factor, setFactor] = useState<MultiFactorResolver | null>(null);
  const [saved, setSaved] = useState(false);
  const nextPassword = useRef('');
  return <form className="feed-form" onSubmit={event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const current = String(values.get('currentPassword') ?? '');
    const password = String(values.get('newPassword') ?? '');
    const code = String(values.get('code') ?? '').trim();
    setSaved(false);
    if (!factor && password !== values.get('repeatPassword')) {
      action.setError('Die neuen Passwörter stimmen nicht überein.');
      return;
    }
    void action.perform(async () => {
      const firebase = await import('./firebase');
      if (factor) await firebase.finishFeedPasswordChange(factor, code, nextPassword.current);
      else {
        const challenge = await firebase.changeFeedPassword(current, password);
        if (challenge) {
          nextPassword.current = password;
          form.reset();
          setFactor(challenge);
          return;
        }
      }
      nextPassword.current = '';
      form.reset();
      setFactor(null);
      setSaved(true);
    });
  }}><fieldset disabled={action.busy}>
    {factor ? <label>Code aus deiner Authenticator-App<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required /></label>
      : <>
        <label>Aktuelles Passwort<input name="currentPassword" type="password" autoComplete="current-password" required /></label>
        <label>Neues Passwort<input name="newPassword" type="password" autoComplete="new-password" minLength={8} required /></label>
        <label>Neues Passwort wiederholen<input name="repeatPassword" type="password" autoComplete="new-password" minLength={8} required /></label>
      </>}
    <FeedMessage text={action.error} error />
    <FeedMessage text={saved ? 'Passwort geändert.' : ''} />
    <div className="feed-actions">
      <button className="feed-button feed-primary" type="submit">{factor ? 'Code bestätigen' : 'Passwort speichern'}</button>
      {factor && <button className="feed-button" type="button" onClick={() => {
        nextPassword.current = '';
        setFactor(null);
        action.setError('');
      }}>Abbrechen</button>}
    </div>
  </fieldset></form>;
}

export function EditProfileForm({ profile, onDone, firstRun = false, personal = false }: {
  profile: Profile; onDone: (profile: Profile) => void; firstRun?: boolean; personal?: boolean;
}) {
  const [photo, setPhoto] = useState<File>();
  const [preview, setPreview] = useState('');
  const [remove, setRemove] = useState(false);
  const action = useFeedAction();
  useEffect(() => {
    if (!photo) { setPreview(''); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const website = normalizeProfileWebsite(named(form, 'website'));
    if (website === null) { action.setError('Gib eine gültige Website-Adresse ein, z. B. dhbw.de.'); return; }
    const handle = personal ? undefined : normalizeProfileHandle(named(form, 'handle'));
    if (handle !== undefined && (handle || profile.platform) && !PROFILE_HANDLE_PATTERN.test(handle)) {
      action.setError('Der Benutzername braucht 3 bis 30 Zeichen. Erlaubt sind Buchstaben, Zahlen, Punkt und Unterstrich.');
      return;
    }
    const fields = { name: personal ? named(form, 'name') : profile.name, bio: named(form, 'bio'), website, handle };
    void action.perform(async () => {
      const avatar = photo ? await uploadFeedPhoto(photo, '', true) : remove ? null : profile.avatar ?? null;
      onDone(await feedCall(personal ? 'updatePrivateProfile' : 'updateProfile', { ...fields, profileId: profile.id, avatar }));
    });
  };
  return <form onSubmit={submit} className="feed-panel feed-form"><fieldset disabled={action.busy}>
    {firstRun && <FeedMessage text="Dein Kanal wurde freigegeben. Richte ihn ein, um deinen ersten Beitrag zu posten." />}
    <div className="feed-actions">
      <ProfileAvatar name={profile.name} photo={preview ? { url: preview, path: '', alt: '' } : remove ? null : profile.avatar} />
      <label className="feed-file feed-button">Profilbild ändern<input type="file" accept="image/*" onChange={event => {
        const file = event.target.files?.[0];
        if (file) { setPhoto(file); setRemove(false); }
      }} /></label>
      {(photo || (profile.avatar && !remove)) && <button type="button" className="feed-button" onClick={() => { setPhoto(undefined); setRemove(true); }}>Entfernen</button>}
    </div>
    {personal ? <label>Name<input name="name" autoComplete="name" defaultValue={profile.name} maxLength={80} required /></label>
      : <label>Freigegebener Kanalname<input className="feed-readonly" readOnly tabIndex={-1} value={profile.name} /></label>}
    {!personal && <label>Benutzername (@)<input name="handle" type="text" defaultValue={profile.handle ? '@' + profile.handle : ''}
      autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={31} required={profile.platform} /></label>}
    <label>Bio<textarea name="bio" defaultValue={profile.bio} maxLength={160} rows={2} /></label>
    <label>Website (optional)<input name="website" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} defaultValue={profile.website} maxLength={300} placeholder="z. B. dhbw.de" /></label>
    {!personal && <label>Freigegebene Standorte<input className="feed-readonly" readOnly tabIndex={-1} value={campusLabel(profile.campuses)} />
      <small>Änderungen nimmt die Plattformverwaltung vor.</small>
    </label>}
    <FeedMessage text={action.error} error />
    <button type="submit" className="feed-button feed-primary">{action.busy ? 'Wird gespeichert …' : firstRun ? 'Kanal fertigstellen' : 'Speichern'}</button>
  </fieldset></form>;
}

export function ReportPostForm({ id, onDone }: {
  id: string; onDone: (result: { duplicate: boolean; hidden: boolean }) => void;
}) {
  const action = useFeedAction();
  return <form className="feed-form" onSubmit={event => {
    event.preventDefault();
    const form = event.currentTarget;
    const reason = named(form, 'reason');
    const detail = named(form, 'detail').trim();
    void action.perform(async () => onDone(await feedCall('reportPost', { id, reason, detail })));
  }}><fieldset disabled={action.busy}>
    <label>Grund<select name="reason" defaultValue="" required>
      <option value="" disabled>Grund auswählen</option>
      {Object.entries(POST_REPORT_REASONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select></label>
    <label>Anmerkung (optional)<textarea name="detail" rows={2} maxLength={350} /></label>
    <FeedMessage text={action.error} error />
    <button type="submit" className="feed-button feed-primary">{action.busy ? 'Wird gesendet …' : 'Meldung senden'}</button>
  </fieldset></form>;
}

type LocalPhoto = { key: string; preview: string; file?: File; uploaded?: Photo; alt: string };
export function ComposeForm({ formId, profiles, course, approvedCourses = [], authorName, existing, inlineSubmit = false, onDone }: {
  formId: string;
  profiles: Profile[];
  course?: FeedCourse;
  approvedCourses?: FeedCourse[];
  authorName?: string;
  existing?: Post;
  inlineSubmit?: boolean;
  onDone: (profileId?: string) => void;
}) {
  const [destination, setDestination] = useState(existing && !existing.course ? existing.author.id : profiles[0]?.id ?? '');
  const [additionalCourseKeys, setAdditionalCourseKeys] = useState<string[]>([]);
  const availableCourses = course ? approvedCourses.filter(item => item.key !== course.key) : [];
  const selectedCourses = availableCourses.filter(item => additionalCourseKeys.includes(item.key));
  const relatedCourses = (existing?.courses ?? selectedCourses).filter(item => item.key !== course?.key);
  const own = profiles.find(profile => profile.id === destination);
  const [hasLink, setHasLink] = useState(!!existing?.link);
  const [linkDraft, setLinkDraft] = useState(existing?.link ?? '');
  const [hasEvent, setHasEvent] = useState(!!existing?.event);
  const [photos, setPhotos] = useState<LocalPhoto[]>(() => (existing?.photos ?? []).map(photo => ({
    key: photo.path, preview: feedMediaUrl(photo.url), uploaded: photo, alt: photo.alt,
  })));
  const [description, setDescription] = useState(existing?.text ?? '');
  const [eventTitle, setEventTitle] = useState(existing?.title ?? '');
  const [pushTeaser, setPushTeaser] = useState('');
  const previewAuthor = course ?? own;
  const showPushPreview = !existing && !!previewAuthor;
  const localURLs = useRef(new Set<string>());
  const action = useFeedAction();
  const id = useRef(existing?.id ?? crypto.getRandomValues(new Uint32Array(4)).join('-'));
  const when = eventInput(existing?.event?.startsAt);
  useEffect(() => {
    const urls = localURLs.current;
    return () => { for (const url of urls) URL.revokeObjectURL(url); urls.clear(); };
  }, []);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const text = description.trim();
    const title = hasEvent ? eventTitle.trim() : '';
    const start = hasEvent ? eventInstant(named(form, 'date'), named(form, 'time')) : NaN;
    if (!text) { action.setError('Für den Beitrag ist ein Text erforderlich.'); return; }
    if (hasEvent && (!title || !Number.isFinite(start))) { action.setError('Für den Termin sind ein Name und eine gültige Uhrzeit erforderlich.'); return; }
    const kind = hasEvent ? 'event' : photos.length ? 'photo' : 'text';
    const teaser = showPushPreview ? normalizePushText(pushTeaser) : '';
    if (pushTextLength(teaser) > PUSH_TEASER_LIMIT) {
      form.querySelector<HTMLInputElement>('input[name=pushTeaser]')?.focus();
      return;
    }
    const eventDetails = hasEvent ? {
      startsAt: start, endsAt: existing?.event?.startsAt === start ? existing.event.endsAt : null,
      place: named(form, 'place'), contact: named(form, 'contact') || existing?.event?.contact || 'none',
    } : null;
    const link = hasLink ? normalizeProfileWebsite(linkDraft) : '';
    if (link === null || (hasLink && !link)) { action.setError('Für den Link-Button ist eine gültige Adresse erforderlich.'); return; }
    void action.perform(async () => {
      const uploaded: Photo[] = [];
      for (const photo of photos) {
        const stored = photo.uploaded ?? await uploadFeedPhoto(photo.file!, photo.alt);
        uploaded.push({ ...stored, alt: photo.alt });
        if (!photo.uploaded) setPhotos(items => items.map(item => item.key === photo.key ? { ...item, uploaded: stored } : item));
      }
      const shareWithCourses = !existing && selectedCourses.length > 0;
      await feedCall(shareWithCourses ? 'saveCoursePost' : 'savePost', { id: id.current, profileId: course ? undefined : destination,
        courseKey: (existing?.courses?.[0] ?? course)?.key,
        additionalCourseKeys: shareWithCourses ? selectedCourses.map(item => item.key) : undefined,
        draft: { kind, title, text, link, photos: uploaded, event: eventDetails }, pushTeaser: teaser || undefined });
      onDone(course ? undefined : destination);
    });
  };

  return <form id={formId} className="feed-panel feed-form" onSubmit={submit}><fieldset disabled={action.busy}>
    {course ? <div className="feed-course-target">
      <div className="feed-course-target-header">
        <div className="feed-author"><FeedIcon kind="post" /><span><strong>{authorName ?? 'Sekretariat'}</strong>
          <small>in Kurs {course.name}</small></span></div>
        {!existing && availableCourses.length > 0 && <details className="feed-course-target-picker">
          <summary className="feed-button"><FeedIcon kind="plus" />Weitere Kurse hinzufügen</summary>
          <div className="feed-course-options">
            {availableCourses.map(item => <label key={item.key} className="team-check">
              <input type="checkbox" checked={additionalCourseKeys.includes(item.key)} onChange={event => {
                const checked = event.target.checked;
                setAdditionalCourseKeys(current => checked ? [...current, item.key] : current.filter(key => key !== item.key));
              }} /><span>{item.name}<small>{item.degree} · {CAMPUS_NAMES[item.site]}</small></span>
            </label>)}
          </div>
        </details>}
      </div>
      {relatedCourses.length > 0 && <small className="feed-muted">
        Auch in {relatedCourses.map(item => item.name).join(', ')}
      </small>}
    </div>
      : profiles.length > 1 && !existing ? <label>Posten als<select value={destination} onChange={event => setDestination(event.target.value)}>
          {profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}{profile.phase && ' · Phase ' + profile.phase}{profile.handle && ' · @' + profile.handle}</option>)}
        </select></label>
      : own && <div className="feed-author"><ProfileAvatar name={own.name} photo={own.avatar} /><span><strong>{own.name}</strong><small>{own.handle ? '@' + own.handle : 'Öffentlicher Beitrag'}</small></span></div>}
    <label>Beitrag<textarea name="text" rows={4} maxLength={1000} required
      value={description} onChange={event => setDescription(event.target.value)} /></label>
    <div className="feed-form-section">
      <div className="feed-upload-row">
        <label className="feed-button feed-file"><FeedIcon kind="photo" />Fotos hinzufügen
          <input type="file" accept="image/*" multiple disabled={photos.length >= 5} onChange={event => {
            const files = Array.from(event.target.files ?? []).filter(file => file.type.startsWith('image/'));
            event.target.value = '';
            const available = 5 - photos.length;
            const added = files.slice(0, available).map(file => {
              const preview = URL.createObjectURL(file);
              localURLs.current.add(preview);
              return { key: preview, preview, file, alt: '' };
            });
            setPhotos(current => [...current, ...added]);
            action.setError(files.length > available ? 'Pro Beitrag sind bis zu fünf Fotos möglich.' : '');
          }} />
        </label>
        <small className="feed-muted" aria-live="polite">{photos.length} von 5 Fotos</small>
      </div>
      <FeedGallery photos={photos.map(photo => ({ path: photo.key, url: photo.preview, alt: photo.alt }))}
        onRemove={index => {
          const photo = photos[index];
          if (localURLs.current.delete(photo.preview)) URL.revokeObjectURL(photo.preview);
          setPhotos(items => items.filter(item => item.key !== photo.key));
        }}
        onReorder={(index, next) => setPhotos(items => {
          const reordered = [...items];
          reordered.splice(next, 0, ...reordered.splice(index, 1));
          return reordered;
        })} />
      {!!photos.length && <details className="feed-optional"><summary>Bildbeschreibungen</summary>{photos.map((photo, index) =>
        <label key={photo.key}>Foto {index + 1}<input value={photo.alt} maxLength={180} onChange={event => {
          const alt = event.target.value;
          setPhotos(items => items.map(item => item.key === photo.key ? { ...item, alt } : item));
        }} /></label>)}</details>}
    </div>
    <label className="feed-switch-row">
      <span>Termin hinzufügen</span>
      <input className="feed-switch" type="checkbox" role="switch" checked={hasEvent} disabled={!!existing?.signupCount}
        onChange={event => setHasEvent(event.target.checked)} />
    </label>
    {hasEvent && <div className="feed-form-section">
      <label>Name des Termins<input name="title" value={eventTitle} onChange={event => setEventTitle(event.target.value)} maxLength={80} required /></label>
      <div className="feed-dates"><label>Datum<input type="date" name="date" defaultValue={when.date} required /></label>
        <label>Uhrzeit<input type="time" name="time" defaultValue={when.time} required /></label></div>
      <label>Ort<input name="place" defaultValue={existing?.event?.place} maxLength={100} /></label>
      <label>Kontakt bei der Anmeldung<select aria-label="Kontakt bei der Anmeldung" name="contact" defaultValue={existing?.event?.contact ?? 'none'} disabled={!!existing?.signupCount}>
        <option value="none">Kein Kontaktfeld</option><option value="email">E-Mail-Adresse</option><option value="phone">Telefonnummer</option>
      </select></label>
      <small className="feed-muted">{existing?.signupCount ? 'Das Kontaktfeld ist nach der ersten Anmeldung festgelegt.' : 'Der Name wird immer abgefragt.'}</small>
    </div>}
    <label className="feed-switch-row"><span>Link-Button hinzufügen</span>
      <input className="feed-switch" type="checkbox" role="switch" checked={hasLink} onChange={event => setHasLink(event.target.checked)} />
    </label>
    {hasLink && <label>Adresse für „Mehr erfahren“<input name="link" type="text" inputMode="url" autoCapitalize="none"
      value={linkDraft} onChange={event => setLinkDraft(event.target.value)} maxLength={300} placeholder="https://…" required /></label>}
    {showPushPreview && <PushPreview formId={formId} profile={previewAuthor} teaser={pushTeaser} onChange={setPushTeaser}
      draft={{ kind: hasEvent ? 'event' : 'text', title: hasEvent ? eventTitle : '', text: description }} />}
    <FeedMessage text={action.error} error />
    {inlineSubmit ? <button type="submit" className="feed-button feed-primary feed-compose-submit">
      {action.busy ? 'Wird veröffentlicht …' : existing ? 'Änderungen speichern' : 'Beitrag veröffentlichen'}
    </button> : action.busy && <FeedMessage text="Wird gespeichert …" />}
  </fieldset></form>;
}

export function SignupForm({ post, registered, onDone, onCalendar }: { post: Post; registered: boolean; onDone: () => void; onCalendar: () => void }) {
  const action = useFeedAction();
  const event = post.event;
  if (!event) return null;
  return <section className="feed-panel feed-form">
    <h3>{post.title}</h3>
    <p className="feed-muted">{dateTime.format(event.startsAt)} Uhr{event.place && ' · ' + event.place}</p>
    {registered ? <>
      <FeedMessage text="Angemeldet und im App-Kalender" />
      <button type="button" className="feed-button feed-primary" onClick={onCalendar}>Im Kalender öffnen</button>
    </> : <form onSubmit={submitEvent => {
      submitEvent.preventDefault();
      const form = submitEvent.currentTarget;
      const name = named(form, 'name');
      const contact = named(form, 'contact');
      void action.perform(async () => {
        await feedCall('subscribe', { id: post.id, name, contact });
        onDone();
      });
    }}><fieldset disabled={action.busy}>
      <label>Vor- und Nachname<input name="name" required autoComplete="name" maxLength={100} /></label>
      {event.contact !== 'none' && <label>{event.contact === 'phone' ? 'Telefonnummer' : 'E-Mail-Adresse'}<input name="contact" type={event.contact === 'phone' ? 'tel' : 'email'}
        autoComplete={event.contact === 'phone' ? 'tel' : 'email'} required maxLength={event.contact === 'phone' ? 35 : 254} /></label>}
      <p className="feed-muted">Deine Angaben erhält der veranstaltende Kanal.</p>
      <FeedMessage text={action.error} error />
      <button className="feed-button feed-primary" type="submit">{action.busy ? 'Wird angemeldet …' : 'Anmeldung bestätigen'}</button>
    </fieldset></form>}
  </section>;
}
