export function DualisRefreshButton({ disabled, onClick }: {
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="dualis__refresh" aria-label="Aktualisieren" title="Aktualisieren"
      disabled={disabled} onClick={onClick}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 4v6h-6M20 10a8 8 0 1 0-.8 6.5" />
      </svg>
    </button>
  );
}
