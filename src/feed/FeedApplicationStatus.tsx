import { CAMPUS_NAMES } from '../../functions/src/model';
import { ChannelPhase } from './ChannelPhase';
import { FeedMessage, useFeedAction } from './FeedForms';
import { EmailVerificationCode } from './EmailVerificationCode';
import { feedEmailCodeEnabled } from './config';
import type { CampusFeedAccount } from './useCampusFeed';

export function FeedApplicationStatus({ account, formal = false, openCoursesOnly = false, onVerified }: {
  account: Pick<CampusFeedAccount, 'viewer' | 'refresh' | 'identity' | 'sendVerification' | 'verificationDelivery' | 'confirmVerification'>;
  formal?: boolean; openCoursesOnly?: boolean; onVerified?: () => void;
}) {
  const action = useFeedAction();
  const applications = account.viewer?.applications ?? (account.viewer?.application ? [account.viewer.application] : []);
  const pending = applications.filter(item => item.status === 'pending' || item.status === 'declined');
  const courseApplication = account.viewer?.courseApplication;
  const course = openCoursesOnly && courseApplication?.status !== 'pending' && courseApplication?.status !== 'unverified'
    ? undefined : courseApplication;
  const granted = new Set(account.viewer?.courses?.map(item => item.key));
  const requestedCourses = course?.courses.filter(item => !openCoursesOnly || !granted.has(item.key)) ?? [];
  const courseVisible = !!course && (!openCoursesOnly || requestedCourses.length > 0);
  const unverified = account.identity && !account.identity.anonymous && account.viewer?.accountVerified === false ? account.identity : null;
  const delivery = account.verificationDelivery;
  if (!unverified && !pending.length && !courseVisible) return null;

  return <div className="feed-form">
    {unverified && <>
      <h3>E-Mail bestätigen</h3>
      {feedEmailCodeEnabled ? <EmailVerificationCode key={unverified.uid} account={account} formal={formal || !!course} onVerified={onVerified} /> : <>
      <p>{formal || course ? 'Bitte öffnen Sie den Bestätigungslink für' : 'Öffne den Bestätigungslink für'} {unverified.email}.</p>
      <button className="feed-button feed-primary" disabled={action.busy} type="button" onClick={() => void action.perform(async () => {
        const verified = await (await import('./firebase')).refreshIdentity();
        if (verified === false) {
          action.setError(formal || course ? 'Ihre E-Mail-Adresse ist noch nicht bestätigt. Bitte öffnen Sie zuerst den Bestätigungslink.'
            : 'Deine E-Mail-Adresse ist noch nicht bestätigt. Öffne zuerst den Bestätigungslink.');
        } else if (verified) await account.refresh();
      })}>{action.busy ? 'Wird geprüft …' : 'Ich habe die E-Mail bestätigt'}</button>
      <FeedMessage text={action.error} error />
      <button className="feed-button" disabled={action.busy || delivery?.status === 'sending'} type="button" onClick={() => {
        action.setError('');
        void account.sendVerification(unverified.uid);
      }}>{delivery?.status === 'sending' ? 'E-Mail wird angefordert …' : 'E-Mail erneut anfordern'}</button>
      {delivery?.status === 'requested' && <FeedMessage text="Bestätigungs-E-Mail angefordert." />}
      {delivery?.status === 'error' && <FeedMessage text={delivery.message ?? ''} error />}
      </>}
    </>}
    {pending.map(application => <div key={application.id}>
      <h3>{application.name}<ChannelPhase phase={application.phase} /></h3>
      <p>{application.status === 'pending' ? 'Kanalantrag in Prüfung' : application.comment || 'Kanalantrag abgelehnt'}</p>
    </div>)}
    {course && courseVisible && <section className="feed-course-summary">
      <h3>Beantragte Kurse</h3>
      <ul>{requestedCourses.map(item => <li key={item.key}>
        <span><strong>{item.name}</strong><small>{item.degree} · {CAMPUS_NAMES[item.site]}</small></span>
        <small>{course.status === 'pending' || course.status === 'unverified' ? 'In Prüfung'
          : course.approvedCourses?.some(approved => approved.key === item.key) ? 'Freigegeben' : 'Abgelehnt'}</small>
      </li>)}</ul>
      {course.proof && <p className="feed-course-proof-name">Nachweis eingereicht · {course.proof.name}</p>}
      {course.comment && <p>{course.comment}</p>}
    </section>}
    {(pending.some(item => item.status === 'pending') || (courseVisible && course?.status === 'pending')) &&
      <button className="feed-button" type="button" onClick={() => void account.refresh()}>Status aktualisieren</button>}
  </div>;
}
