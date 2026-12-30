import { useEffect, useState } from 'react';

const STATUS_MESSAGES = [
  'Initializing citizen services...',
  'Establishing secure connection...',
  'Preparing grievance services...',
  'Loading your dashboard...',
];

export function GovLoadingScreen({ elapsedSec }: { elapsedSec: number }) {
  const [msgIndex, setMsgIndex] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % STATUS_MESSAGES.length);
    }, 1800);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center p-6"
      style={{ backgroundColor: 'var(--js-bg)', color: 'var(--js-text)' }}
      role="status"
      aria-live="polite"
      aria-label="Loading JanSetu"
    >
      <div
        className="w-full max-w-md border p-8 text-center"
        style={{ backgroundColor: 'var(--js-surface)', borderColor: 'var(--js-border)' }}
      >
        {/* Minimal JanSetu Civic Bridge Logo */}
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center">
          <svg width="48" height="48" viewBox="0 0 36 36" fill="none" aria-hidden="true">
            <rect width="36" height="36" rx="6" fill="#142B45" />
            <path d="M7 24C10 16 26 16 29 24" stroke="#E58A26" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M12 24V18M18 24V15M24 24V18" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
            <circle cx="18" cy="11" r="2.2" fill="#287A55" />
          </svg>
        </div>

        <h1 className="font-display text-lg font-bold tracking-tight">
          JanSetu – Citizen Grievance Redressal Platform
        </h1>
        <p className="mt-1 text-xs font-medium" style={{ color: 'var(--js-muted)' }}>
          Connecting Citizens, Empowering Governance.
        </p>

        <div className="mt-6 flex items-center justify-center gap-2">
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
            style={{ color: 'var(--js-navy)' }}
            aria-hidden="true"
          />
          <span className="text-xs font-semibold">{STATUS_MESSAGES[msgIndex]}</span>
        </div>

        {elapsedSec >= 4 && (
          <p className="mt-2 text-[11px] tabular-nums" style={{ color: 'var(--js-muted)' }}>
            {elapsedSec}s elapsed · Establishing backend connection…
          </p>
        )}
      </div>
    </div>
  );
}
