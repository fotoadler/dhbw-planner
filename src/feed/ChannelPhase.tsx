import './channelPhase.css';

export function ChannelPhase({ phase }: { phase?: string }) {
  return phase ? <span className="feed-phase" role="img" aria-label={'Phase ' + phase}>{phase}</span> : null;
}

export function ChannelPhaseField({ phase }: { phase?: string }) {
  return <label>Phase (optional)
    <input className="feed-phase-input" name="phase" defaultValue={phase} placeholder="z. B. A"
      maxLength={1} pattern="[A-Za-z]" autoCapitalize="characters" autoComplete="off" spellCheck={false}
      title="Ein Buchstabe von A bis Z" />
  </label>;
}
