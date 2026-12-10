import { useId, useLayoutEffect, useRef, useState } from 'react';

// Keep a normal campus announcement readable in full, even on compact screens.
const MIN_PREVIEW_LENGTH = 800;

export function PostTextPreview({ text, enabled }: { text: string; enabled: boolean }) {
  return enabled && text.length > MIN_PREVIEW_LENGTH ? <ExpandableText text={text} /> : <p>{text}</p>;
}

function ExpandableText({ text }: { text: string }) {
  const id = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);

  useLayoutEffect(() => {
    const frame = viewport.current;
    const content = paragraph.current;
    if (!frame || !content || expanded) return;
    const measure = () => setOverflow(content.offsetHeight > frame.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(content);
    measure();
    return () => observer.disconnect();
  }, [expanded, text]);

  return <>
    <div id={id} ref={viewport} className="feed-text-preview" data-expanded={expanded} data-overflow={overflow}>
      <p ref={paragraph}>{text}</p>
    </div>
    {(overflow || expanded) && <button type="button" className="feed-text-toggle" aria-expanded={expanded}
      aria-controls={id} onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Weniger anzeigen' : 'Mehr lesen'}
    </button>}
  </>;
}
