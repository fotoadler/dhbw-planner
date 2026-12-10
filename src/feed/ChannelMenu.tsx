import { useEffect, useId, useRef, useState } from 'react';
import { FeedIcon } from './FeedCards';
import './channelMenu.css';

type ChannelOption = { label: string } & ({ select: () => void } | { href: string });

export function ChannelMenu({ options, active = true, label = 'Kanaloptionen' }: {
  options: ChannelOption[];
  active?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!active) setOpen(false);
    if (!active || !open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, [active, open]);

  return <div className="feed-channel-options" ref={root} onKeyDown={event => {
    if (!open || event.key !== 'Escape') return;
    event.stopPropagation();
    setOpen(false);
    trigger.current?.focus();
  }} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button type="button" className="feed-icon feed-channel-tool" ref={trigger}
      aria-label={label} aria-expanded={active && open} aria-controls={id}
      onClick={() => setOpen(value => !value)}><FeedIcon kind="more" /></button>
    <div className="feed-channel-menu" id={id} hidden={!active || !open}>
      {options.map(option => 'href' in option
        ? <a key={option.label} className="feed-button" href={option.href} onClick={() => setOpen(false)}>{option.label}</a>
        : <button key={option.label} type="button" className="feed-button" onClick={() => {
          setOpen(false);
          option.select();
        }}>{option.label}</button>)}
    </div>
  </div>;
}
