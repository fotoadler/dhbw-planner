import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Capacitor } from '@capacitor/core';
import { FeedIcon } from './FeedCards';
import styles from './accountSheet.module.css';

interface AccountPage {
  key: string;
  title: string;
  render: () => ReactNode;
}

export function FeedAccountSheet({ pages, dismiss, dismissLabel = 'Konto schließen', back, slideRef }: {
  pages: AccountPage[];
  dismiss: () => void;
  dismissLabel?: string;
  back?: () => void;
  slideRef: RefObject<HTMLDivElement>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const header = useRef<HTMLElement>(null);
  const contents = useRef<HTMLDivElement>(null);
  const current = pages[pages.length - 1];

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    node.focus({ preventScroll: true });
    return () => { node.close(); };
  }, []);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const size = () => {
      node.style.setProperty('--sheet-content-height', `${(header.current?.offsetHeight ?? 0) + (contents.current?.offsetHeight ?? 0)}px`);
      const viewport = window.visualViewport;
      if (viewport) {
        node.style.setProperty('--sheet-visible-height', `${viewport.height}px`);
        node.style.setProperty('--sheet-keyboard', `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
      }
    };
    const observer = new ResizeObserver(size);
    if (header.current) observer.observe(header.current);
    if (contents.current) observer.observe(contents.current);
    size();
    window.visualViewport?.addEventListener('resize', size);
    window.visualViewport?.addEventListener('scroll', size);
    return () => {
      observer.disconnect();
      window.visualViewport?.removeEventListener('resize', size);
      window.visualViewport?.removeEventListener('scroll', size);
    };
  }, [current.key]);

  return <dialog className={styles.sheet} aria-label={current.title} ref={dialog}
    onCancel={event => { event.preventDefault(); (back ?? dismiss)(); }}
    onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
    <div className={`feed-transition ${styles.surface}`} data-feed-subpage="" ref={slideRef}>
      {pages.map((page, index) => {
        const layer = index === pages.length - 1 ? 'active' : index === pages.length - 2 ? 'previous' : 'hidden';
        return <AccountPane key={page.key} page={page} layer={layer} header={header} contents={contents}
          back={index > 0 ? back : undefined} dismiss={dismiss} dismissLabel={dismissLabel} />;
      })}
    </div>
  </dialog>;
}

function AccountPane({ page, layer, header, contents, back, dismiss, dismissLabel }: {
  page: AccountPage; layer: 'active' | 'previous' | 'hidden';
  header: RefObject<HTMLElement>; contents: RefObject<HTMLDivElement>;
  back?: () => void; dismiss: () => void; dismissLabel: string;
}) {
  const swipeStart = useRef(0);
  const active = layer === 'active';
  return <div className={`feed-transition-pane ${styles.pane}`} data-feed-layer={layer} aria-hidden={!active}
    ref={node => { if (node) node.inert = !active; }}>
    <header className={styles.header} ref={active ? header : undefined}>
      <div className={styles.grabber} aria-hidden="true"
        onTouchStart={event => { swipeStart.current = event.touches[0].clientY; }}
        onTouchEnd={event => { if (event.changedTouches[0].clientY - swipeStart.current > 42) dismiss(); }} />
      <div className={styles.title}>
        {back && <button className="feed-icon" type="button" aria-label="Zurück im Konto" onClick={back}><FeedIcon kind="back" /></button>}
        <h2>{page.title}</h2>
        <button className="feed-icon" type="button" aria-label={dismissLabel} onClick={dismiss}><FeedIcon kind="close" /></button>
      </div>
    </header>
    <div className={styles.scroll}>
      <div className={styles.content} ref={active ? contents : undefined}>{page.render()}</div>
    </div>
  </div>;
}

export function SheetRow({ icon, title, subtitle, href, onClick }: { icon?: ReactNode; title: ReactNode; subtitle?: string; href?: string; onClick?: () => void }) {
  const contents = <>
    {icon && <span className={styles.rowIcon}>{icon}</span>}
    <span className={styles.rowText}><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}</span>
    {(onClick || href) && <span className={styles.chevron}><FeedIcon kind="back" /></span>}
  </>;
  if (href) return <a className={styles.row} href={href} target={Capacitor.isNativePlatform() ? undefined : '_blank'} rel="noopener noreferrer">{contents}</a>;
  return onClick ? <button className={styles.row} type="button" onClick={onClick}>{contents}</button>
    : <div className={styles.row}>{contents}</div>;
}
