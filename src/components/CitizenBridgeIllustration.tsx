import React from 'react';

/**
 * Architectural vector illustration showing JanSetu as the digital bridge
 * connecting Citizens (reporting civic issues) with Government departments
 * (processing and resolving complaints).
 */
export const CitizenBridgeIllustration: React.FC<{ className?: string }> = ({ className = '' }) => {
  return (
    <div
      className={`relative w-full max-w-[440px] rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#1A3554]/90 via-[#142B45]/95 to-[#0F2238]/95 p-4 shadow-2xl backdrop-blur-sm ${className}`}
      role="img"
      aria-label="Illustration of JanSetu bridging citizens and government departments for transparent grievance resolution"
    >
      <svg
        viewBox="0 0 460 280"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-auto w-full"
      >
        <defs>
          <linearGradient id="bridgeArchGrad" x1="60" y1="175" x2="400" y2="175" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="50%" stopColor="#2DD4BF" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
          <linearGradient id="deckGrad" x1="40" y1="195" x2="420" y2="195" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#CCFBF1" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="waterGrad" x1="230" y1="220" x2="230" y2="268" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#142B45" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="flowLineGrad" x1="90" y1="80" x2="370" y2="80" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E58A26" />
            <stop offset="50%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#14B8A6" />
          </linearGradient>
        </defs>

        {/* Subtle sky grid / atmospheric arcs */}
        <circle cx="230" cy="145" r="115" stroke="#38BDF8" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="4 6" />
        <circle cx="230" cy="145" r="82" stroke="#2DD4BF" strokeOpacity="0.12" strokeWidth="1" />

        {/* Stylized water / gap beneath the bridge */}
        <path
          d="M24 228 Q125 218 230 228 T436 228 L436 266 L24 266 Z"
          fill="url(#waterGrad)"
        />
        <path d="M95 242 Q145 236 195 242" stroke="#38BDF8" strokeOpacity="0.28" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M255 246 Q305 240 355 246" stroke="#2DD4BF" strokeOpacity="0.28" strokeWidth="1.5" strokeLinecap="round" />

        {/* Left Bank (Citizens) */}
        <path d="M16 205 L118 205 L106 232 L16 232 Z" fill="#1E3A5F" stroke="#38BDF8" strokeOpacity="0.25" strokeWidth="1" />
        {/* Right Bank (Government) */}
        <path d="M342 205 L444 205 L444 232 L354 232 Z" fill="#1E3A5F" stroke="#2DD4BF" strokeOpacity="0.25" strokeWidth="1" />

        {/* Architectural Bridge: Towers */}
        <rect x="132" y="112" width="10" height="94" rx="2" fill="#E0F2FE" fillOpacity="0.9" />
        <rect x="318" y="112" width="10" height="94" rx="2" fill="#CCFBF1" fillOpacity="0.9" />
        <circle cx="137" cy="110" r="4" fill="#38BDF8" />
        <circle cx="323" cy="110" r="4" fill="#2DD4BF" />

        {/* Suspension Cables */}
        <path d="M72 195 Q105 155 137 112" stroke="#38BDF8" strokeOpacity="0.6" strokeWidth="1.5" fill="none" />
        <path d="M137 112 Q230 182 323 112" stroke="url(#bridgeArchGrad)" strokeWidth="2.2" fill="none" />
        <path d="M323 112 Q355 155 388 195" stroke="#2DD4BF" strokeOpacity="0.6" strokeWidth="1.5" fill="none" />

        {/* Vertical Hanger Cables */}
        <line x1="168" y1="138" x2="168" y2="195" stroke="#38BDF8" strokeOpacity="0.4" strokeWidth="1.2" />
        <line x1="199" y1="150" x2="199" y2="195" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="1.2" />
        <line x1="230" y1="154" x2="230" y2="195" stroke="#2DD4BF" strokeOpacity="0.55" strokeWidth="1.4" />
        <line x1="261" y1="150" x2="261" y2="195" stroke="#2DD4BF" strokeOpacity="0.45" strokeWidth="1.2" />
        <line x1="292" y1="138" x2="292" y2="195" stroke="#2DD4BF" strokeOpacity="0.4" strokeWidth="1.2" />

        {/* Bridge Arch Support */}
        <path
          d="M112 205 Q230 156 348 205"
          stroke="url(#bridgeArchGrad)"
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
        />

        {/* Bridge Deck */}
        <rect x="64" y="193" width="332" height="8" rx="4" fill="url(#deckGrad)" />

        {/* Center JanSetu Keystone Pill */}
        <rect x="196" y="185" width="68" height="20" rx="10" fill="#142B45" stroke="#2DD4BF" strokeWidth="1.5" />
        <text
          x="230"
          y="198.5"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="1.2"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          JANSETU
        </text>

        {/* LEFT SIDE: Citizens (clean geometric figures) */}
        {/* Citizen 1 (foreground) */}
        <circle cx="56" cy="154" r="9" fill="#E0F2FE" />
        <path d="M41 193 C41 174 71 174 71 193 Z" fill="#38BDF8" />
        {/* Citizen 2 (secondary) */}
        <circle cx="82" cy="161" r="7.5" fill="#BAE6FD" />
        <path d="M70 193 C70 177 94 177 94 193 Z" fill="#0284C7" />
        {/* Citizen 3 (tertiary) */}
        <circle cx="34" cy="163" r="7" fill="#BAE6FD" />
        <path d="M23 193 C23 179 45 179 45 193 Z" fill="#0369A1" />

        {/* RIGHT SIDE: Government Administration Building */}
        {/* Base & Steps */}
        <rect x="358" y="188" width="76" height="6" rx="1" fill="#E2E8F0" />
        {/* Main Facade */}
        <rect x="364" y="142" width="64" height="46" rx="2" fill="#1E3A5F" stroke="#2DD4BF" strokeOpacity="0.55" strokeWidth="1.2" />
        {/* Pillars */}
        <rect x="371" y="146" width="5" height="42" fill="#E0F2FE" fillOpacity="0.85" />
        <rect x="385" y="146" width="5" height="42" fill="#E0F2FE" fillOpacity="0.85" />
        <rect x="402" y="146" width="5" height="42" fill="#E0F2FE" fillOpacity="0.85" />
        <rect x="416" y="146" width="5" height="42" fill="#E0F2FE" fillOpacity="0.85" />
        {/* Central Entrance */}
        <rect x="392" y="166" width="8" height="22" rx="1" fill="#0EA5E9" fillOpacity="0.7" />
        {/* Pediment & Roof */}
        <polygon points="359,142 396,122 433,142" fill="#2DD4BF" fillOpacity="0.22" stroke="#2DD4BF" strokeWidth="1.4" />
        <rect x="394" y="112" width="4" height="10" rx="1" fill="#2DD4BF" />
        <circle cx="396" cy="110" r="3" fill="#E58A26" />

        {/* Flowing Data / Grievance Resolution Arc */}
        <path
          d="M78 124 C135 58, 325 58, 382 114"
          stroke="url(#flowLineGrad)"
          strokeWidth="2.2"
          strokeDasharray="5 4"
          strokeLinecap="round"
          fill="none"
        />

        {/* Node 1: Complaint Submitted (Left) */}
        <g transform="translate(66, 98)">
          <rect x="0" y="0" width="28" height="28" rx="8" fill="#142B45" stroke="#E58A26" strokeWidth="1.6" />
          <path d="M9 10 H19 M9 14 H19 M9 18 H15" stroke="#E58A26" strokeWidth="1.8" strokeLinecap="round" />
        </g>

        {/* Node 2: Tracked & Routed (Center) */}
        <g transform="translate(214, 58)">
          <rect x="0" y="0" width="32" height="32" rx="16" fill="#142B45" stroke="#38BDF8" strokeWidth="1.6" />
          <circle cx="16" cy="16" r="5" fill="#38BDF8" />
          <circle cx="16" cy="16" r="9.5" stroke="#38BDF8" strokeOpacity="0.4" strokeWidth="1.2" />
        </g>

        {/* Node 3: Resolved (Right) */}
        <g transform="translate(366, 86)">
          <rect x="0" y="0" width="28" height="28" rx="14" fill="#142B45" stroke="#14B8A6" strokeWidth="1.6" />
          <path d="M9 14.5 L12.5 18 L19.5 11" stroke="#2DD4BF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>

        {/* Labels */}
        <text x="58" y="222" textAnchor="middle" fill="#BAE6FD" fontSize="9.5" fontWeight="600" fontFamily="system-ui, -apple-system, sans-serif">
          CITIZENS
        </text>
        <text x="396" y="222" textAnchor="middle" fill="#99F6E4" fontSize="9.5" fontWeight="600" fontFamily="system-ui, -apple-system, sans-serif">
          GOVERNMENT
        </text>
      </svg>

      {/* Subtle caption bar */}
      <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2 text-[11px] text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#E58A26]" />
          Report Issue
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-sky-400" />
          Track &amp; Route
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-teal-400" />
          Verified Resolution
        </span>
      </div>
    </div>
  );
};
