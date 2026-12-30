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
      className="flex min-h-screen flex-col bg-white text-[#202124]"
      role="status"
      aria-live="polite"
      aria-label="Loading JanSetu"
    >
      {/* Subtle Tricolour Top Accent */}
      <div className="grid h-1.5 w-full grid-cols-3" aria-hidden="true">
        <div className="bg-[#FF9933]" />
        <div className="bg-white" />
        <div className="bg-[#138808]" />
      </div>

      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md border border-slate-200 bg-[#F5F7FA] p-8 text-center">
          {/* Ashoka Chakra-inspired 24-spoke civic wheel */}
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center">
            <svg
              viewBox="0 0 64 64"
              className="h-14 w-14 animate-spin text-[#17365D] motion-reduce:animate-none"
              style={{ animationDuration: '8s' }}
              aria-hidden="true"
            >
              <circle cx="32" cy="32" r="28" fill="none" stroke="currentColor" strokeWidth="2.5" />
              <circle cx="32" cy="32" r="5" fill="currentColor" />
              {Array.from({ length: 12 }).map((_, i) => {
                const angle = (i * 30 * Math.PI) / 180;
                const x1 = 32 + 5 * Math.cos(angle);
                const y1 = 32 + 5 * Math.sin(angle);
                const x2 = 32 + 28 * Math.cos(angle);
                const y2 = 32 + 28 * Math.sin(angle);
                return (
                  <line
                    key={i}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                );
              })}
            </svg>
          </div>

          <h1 className="text-lg font-bold tracking-tight text-[#17365D]">
            JanSetu – Citizen Grievance Redressal Platform
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-600">
            Connecting Citizens. Empowering Governance.
          </p>

          <div className="mt-6 h-1 w-full overflow-hidden bg-slate-200" aria-hidden="true">
            <div className="h-full w-2/5 bg-[#17365D] animate-boot-slide motion-reduce:w-3/5 motion-reduce:animate-none" />
          </div>

          <p className="mt-3 text-xs font-semibold text-[#17365D]">
            {STATUS_MESSAGES[msgIndex]}
          </p>
          {elapsedSec >= 4 && (
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
              {elapsedSec}s elapsed · Establishing backend connection…
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
