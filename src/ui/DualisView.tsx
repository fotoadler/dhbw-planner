import { useEffect, useState } from 'react';
import { DualisExam, DualisModule } from '../dualis/types';
import { UseDualis } from './useDualis';
import type { DualisPage } from './backNavigation';
import { DualisDocuments } from './DualisDocuments';
import { DualisRefreshButton } from './DualisRefreshButton';
import { siteConfigurationFor } from '../dhbw/siteConfiguration';
import { isSecureStorageAvailable } from '../store/dualis';

interface DualisViewProps {
  dualis: UseDualis;
  site?: string;
  /** Unteransicht wird in App gehalten, damit sie den Tab-Wechsel überlebt. */
  page: DualisPage;
}

export function DualisView({ dualis, site, page }: DualisViewProps) {
  const siteConfig = siteConfigurationFor(site);
  const { loadExams, loginState } = dualis;
  useEffect(() => {
    if (page === 'exams' && loginState === 'logged-in') void loadExams();
  }, [page, loginState, loadExams]);
  const restoring = dualis.restoreState === 'loading';
  if (restoring && !dualis.savedAt) {
    return <div className="dualis dualis--unlock">
      <div className="dualis__restore-status" role="status">
        <span className="setup__spinner" aria-hidden="true" />
        <span>Anmeldung wird wiederhergestellt …</span>
      </div>
    </div>;
  }
  const offline = dualis.restoreState === 'retry' && Boolean(dualis.savedAt);
  if (!restoring && !offline && dualis.loginState !== 'logged-in') {
    return (
      <DualisLogin
        initialUsername={dualis.prefs.username}
        initialRememberUsername={dualis.prefs.rememberUsername}
        initialRememberCredentials={dualis.prefs.rememberCredentials}
        usernameDescription={siteConfig.dualis.description}
        loading={dualis.loginState === 'logging-in' || dualis.loading}
        error={dualis.error}
        onLogin={dualis.login}
        onRetry={dualis.restoreState === 'retry' ? dualis.restore : undefined}
      />
    );
  }

  const overview = restoring || offline || page === 'overview';
  if (!overview && page === 'documents') {
    return (
      <div className="dualis">
        {dualis.documents && <DualisDocuments archive={dualis.documents} />}
      </div>
    );
  }

  return (
    <div className="dualis">
      {dualis.notice && <p className="dualis__notice">{dualis.notice}</p>}
      {!overview ? (
        dualis.examsError && <p className="dualis__notice">{dualis.examsError}
          {!dualis.selectedSemester && <DualisRefreshButton disabled={false} onClick={() => void loadExams()} />}
        </p>
      ) : <>
        {dualis.error && <p className="dualis__notice">{dualis.error}</p>}
        {dualis.savedAt && <p role="status" className="dualis__notice">
          Stand {new Date(dualis.savedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}
          {(restoring || dualis.loading) && ' · Wird aktualisiert …'}
        </p>}
      </>}

      {offline && <button type="button" className="dualis__textbtn" onClick={() => void dualis.logout()}>Abmelden</button>}
      {overview ? (
        <DualisOverview
          loading={restoring || dualis.loading}
          summary={dualis.dashboard?.summary ?? null}
          modules={dualis.dashboard?.modules ?? []}
          onLoadModule={restoring || offline ? undefined : dualis.loadModuleExams}
          onRefresh={offline ? dualis.restore : dualis.refresh}
        />
      ) : (
        <DualisExams
          loading={Boolean(dualis.examsLoading)}
          semesters={dualis.dashboard?.semesters ?? []}
          selectedSemester={dualis.selectedSemester}
          modules={dualis.semesterModules}
          onSelectSemester={dualis.selectSemester}
          onLoadModule={dualis.loadModuleExams}
        />
      )}
    </div>
  );
}

interface LoginProps {
  initialUsername: string;
  initialRememberUsername: boolean;
  initialRememberCredentials: boolean;
  usernameDescription: string;
  loading: boolean;
  error: string | null;
  onRetry?: () => Promise<void>;
  onLogin: (
    credentials: { username: string; password: string },
    rememberUsername: boolean,
    rememberCredentials: boolean,
  ) => Promise<void>;
}

function DualisLogin({
  initialUsername,
  initialRememberUsername,
  initialRememberCredentials,
  usernameDescription,
  loading,
  error,
  onLogin,
  onRetry,
}: LoginProps) {
  // Ohne Keystore beziehungsweise Keychain gibt es keinen sicheren Ablageort für
  // das Passwort — im Web wird das Angebot deshalb weggelassen.
  const canRememberCredentials = isSecureStorageAvailable();
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const [rememberUsername, setRememberUsername] = useState(initialRememberUsername);
  const [rememberCredentials, setRememberCredentials] = useState(initialRememberCredentials && canRememberCredentials);

  // Preferences werden beim App-Start asynchron geladen. So aktualisiert sich
  // das Formular auch dann, wenn es bereits vor dem Laden gerendert wurde.
  useEffect(() => {
    setUsername(initialUsername);
    setRememberUsername(initialRememberUsername);
    setRememberCredentials(initialRememberCredentials && canRememberCredentials);
  }, [canRememberCredentials, initialRememberCredentials, initialRememberUsername, initialUsername]);

  const submit = () => {
    if (!username.trim() || !password) return;
    void onLogin({ username: username.trim(), password }, rememberUsername, rememberCredentials);
  };

  return (
    <div className="dualis dualis--login">
      <form className="dualis-login" method="post" autoComplete="on" onSubmit={event => {
        event.preventDefault();
        if (!loading) submit();
      }}>
        <h2>Dualis anmelden</h2>
        <p>{usernameDescription}</p>

        <label className="sheet__label" htmlFor="dualis-user">
          Benutzername
        </label>
        <input
          id="dualis-user"
          name="username"
          autoComplete="username"
          className="sheet__input"
          value={username}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={loading}
          onChange={(event) => setUsername(event.target.value)}
        />

        <label className="sheet__label" htmlFor="dualis-password">
          Passwort
        </label>
        <input
          id="dualis-password"
          name="password"
          autoComplete="current-password"
          className="sheet__input"
          type="password"
          value={password}
          disabled={loading}
          onChange={(event) => setPassword(event.target.value)}
        />

        <label className="dualis-login__check">
          <span>Benutzername merken</span>
          <input
            type="checkbox"
            checked={rememberUsername}
            disabled={loading}
            onChange={(event) => setRememberUsername(event.target.checked)}
          />
        </label>

        {canRememberCredentials && (
          <label className="dualis-login__check">
            <span>Angemeldet bleiben</span>
            <input
              type="checkbox"
              checked={rememberCredentials}
              disabled={loading}
              onChange={(event) => setRememberCredentials(event.target.checked)}
            />
          </label>
        )}

        {error && <p className="setup__error" role="status">{error}</p>}
        {onRetry && <button type="button" className="sheet__textbtn" onClick={() => void onRetry()}>Erneut versuchen</button>}

        <button type="submit" className="setup__button" disabled={loading || !username.trim() || !password}>
          {loading ? 'Melde an …' : 'Anmelden'}
        </button>
      </form>
    </div>
  );
}

interface OverviewProps {
  loading: boolean;
  summary: {
    gpaTotal: number | null;
    gpaMainModules: number | null;
    creditsGained: number | null;
    creditsTotal: number | null;
  } | null;
  modules: DualisModule[];
  onLoadModule?: UseDualis['loadModuleExams'];
  onRefresh: () => Promise<void>;
}

function DualisOverview({ loading, summary, modules, onRefresh, onLoadModule }: OverviewProps) {
  return (
    <>
      <section className="dualis-metrics">
        <Metric value={formatGpa(summary?.gpaTotal)} label="GPA gesamt" />
        <Metric value={formatGpa(summary?.gpaMainModules)} label="Hauptmodule" />
        <Metric
          value={
            summary?.creditsGained != null && summary?.creditsTotal != null
              ? `${formatValue(summary?.creditsGained)} / ${formatValue(summary?.creditsTotal)}`
              : '–'
          }
          label="Credits"
        />
      </section>

      <div className="dualis__sectionhead">
        <h2>Modulnoten</h2>
        <DualisRefreshButton disabled={loading} onClick={() => void onRefresh()} />
      </div>

      {loading && modules.length === 0 ? (
        <p className="dayview__empty">Lade Dualis …</p>
      ) : (
        <div className="dualis-table">
          <div className="dualis-table__head">
            <span>Modul</span>
            <span>Credits</span>
            <span>Note</span>
          </div>
          {modules.map((module) => (
            <ExpandableModule key={JSON.stringify([module.id, module.detailsUrl, module.grade])}
              module={module} load={onLoadModule} />
          ))}
        </div>
      )}
    </>
  );
}

interface ExamsProps {
  loading: boolean;
  semesters: string[];
  selectedSemester: string;
  modules: DualisModule[];
  onSelectSemester: (name: string) => Promise<void>;
  onLoadModule: UseDualis['loadModuleExams'];
}

function DualisExams({
  loading,
  semesters,
  selectedSemester,
  modules,
  onSelectSemester,
  onLoadModule,
}: ExamsProps) {
  return (
    <>
      <label className="dualis-select">
        <span>Semester</span>
        <select
          value={selectedSemester}
          disabled={loading}
          onChange={(event) => void onSelectSemester(event.target.value)}
        >
          {semesters.map((semester) => (
            <option key={semester} value={semester}>
              {semester}
            </option>
          ))}
        </select>
      </label>

      {loading && modules.length === 0 ? (
        <p className="dayview__empty">Lade Prüfungen …</p>
      ) : modules.length === 0 ? (
        <p className="dayview__empty">Keine Module in diesem Semester.</p>
      ) : (
        <div className="dualis-table">
          <div className="dualis-table__head">
            <span>Modul</span>
            <span>Credits</span>
            <span>Note</span>
          </div>
          {modules.map(module => (
            <ExpandableModule key={JSON.stringify([selectedSemester, module.id, module.detailsUrl])}
              module={module} load={loading ? undefined : onLoadModule} />
          ))}
        </div>
      )}
    </>
  );
}

function cleanSubject(value: string) {
  return value
    .replace(/^\w+\.\d+\s+/, '')
    .replace(/\s*\((?:\d+(?:[.,]\d+)?\s*%|\d+(?:[.,]\d+)?(?:\s*(?:Pkt\.?|Punkte))?|(?:Prof\.?|Dr\.?|Herr|Frau)\s+[^()]*|[A-Z]+-[A-Z]+\d{2}[A-Z]?)\)/gi, '')
    .replace(/[_\s]+\d+\s*(?:Pkt\.?|Punkte)$/i, '').trim();
}

function pointLabel(exam: DualisExam) {
  const score = exam.points?.match(/^(\d+(?:[.,]\d+)?)(?:\s*(?:\/|von)\s*(\d+(?:[.,]\d+)?))?\s*(?:Pkt\.?|Punkte)?$/i);
  if (!score) return '';
  const format = (value: string) => value.replace('.', ',').replace(/,0+$/, '');
  const max = score[2] || exam.maxPoints;
  return format(score[1]) + (max && /^\d+(?:[.,]\d+)?$/.test(max) && Number(max.replace(',', '.')) > 0
    ? '/' + format(max) : '') + ' Pkt.';
}

function subgrades(module: DualisModule, exams: DualisExam[]) {
  const rows = exams.map(exam => {
    const subject = cleanSubject(exam.moduleName);
    const name = cleanSubject(exam.name);
    const specific = subject && subject !== module.name && !/^Modulabschlussleistung(?:en)?$/i.test(subject);
    const generic = /^(?:Klausur(?: oder Portfolio)?|Portfolio|Prüfung|Modulprüfung|Modulabschlussprüfung|schriftliche Prüfung|mündliche Prüfung)$/i;
    const label = specific && (!name || generic.test(name)) ? subject : name;
    const value = Number(exam.grade.replace(',', '.'));
    const grade = value >= 1 && value <= 5 ? exam.grade.replace('.', ',')
      : /^(b|bestanden)$/i.test(exam.grade) ? 'Bestanden'
      : /^(nb|nicht bestanden)$/i.test(exam.grade) ? 'Nicht bestanden' : pointLabel(exam);
    const finalExam = !specific && (generic.test(label) || label === module.name) &&
      (!exam.name.includes('%') || /100\s*%/.test(exam.name));
    return { label, grade, finalExam, attempt: exam.attempt, semester: exam.semester,
      showSemester: !specific && generic.test(label) && /%/.test(exam.name) && !/100\s*%/.test(exam.name) };
  });
  const attempts = new Set(rows.map(row => row.attempt));
  return rows.filter(row => row.label && row.grade && !(attempts.size === 1 && row.finalExam &&
    row.grade && Number(row.grade.replace(',', '.')) === Number(module.grade.replace(',', '.'))))
    .map(row => ({
      ...row,
      label: row.attempt && rows.some(other => other.label === row.label && other.attempt !== row.attempt)
        ? row.label + ' (' + row.attempt + ')'
        : row.showSemester && row.semester ? row.label + ' (' + row.semester + ')' : row.label,
    }));
}

function ExpandableModule({ module, load }: {
  module: DualisModule;
  load?: UseDualis['loadModuleExams'];
}) {
  const [open, setOpen] = useState(false);
  const [exams, setExams] = useState<DualisExam[]>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const fetchExams = async () => {
    if (!load || loading || exams) return;
    setLoading(true);
    setFailed(false);
    try {
      setExams(await load(module));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  if (!load) return <ModuleRow module={module} />;
  const rows = exams && subgrades(module, exams);
  return (
    <div className="dualis-module">
      <button type="button" className="dualis-module__button" aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open) void fetchExams();
        }}>
        <ModuleRow module={module} tappable expanded={open} />
      </button>
      {open && <div className="dualis-exams" aria-live="polite">
        {loading && <p>Teilnoten werden geladen …</p>}
        {failed && <p>Teilnoten konnten nicht geladen werden.{' '}
          <button type="button" className="dualis__textbtn" onClick={() => void fetchExams()}>Erneut versuchen</button>
        </p>}
        {rows?.length === 0 && <p>Keine separaten Teilnoten.</p>}
        {rows?.map(({ label, grade }, index) => (
          <div className="dualis-exam" key={index}>
            <span>{label}</span>
            <strong>{grade}</strong>
          </div>
        ))}
      </div>}
    </div>
  );
}

function Metric({ value, label }: { value: string; label: string }) {
  return (
    <div className="dualis-metric">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function ModuleRow({ module, tappable = false, expanded = false }: {
  module: DualisModule;
  tappable?: boolean;
  expanded?: boolean;
}) {
  return (
    <div className={`dualis-mrow${tappable ? ' dualis-mrow--tap' : ''}${expanded ? ' is-expanded' : ''}`}>
      <span className="dualis-mrow__name">{module.name || module.id}</span>
      <span className="dualis-mrow__credits">{module.credits || ''}</span>
      <span className="dualis-mrow__grade">{module.grade || ''}</span>
      <span className="dualis-mrow__status">
        {module.passed ? (
          <svg className="dualis-mrow__check" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-label="bestanden">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        ) : null}
      </span>
    </div>
  );
}

function formatValue(value: number | null | undefined): string {
  if (value === null || value === undefined) return '–';
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(value);
}

export function formatGpa(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '–';
  return new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(value);
}
