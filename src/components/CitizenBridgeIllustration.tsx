import React from 'react';

/**
 * Architectural vector illustration showing JanSetu as the digital bridge
 * connecting Citizens (reporting civic issues) with Government departments
 * (processing and resolving complaints).
 */
export const CitizenBridgeIllustration: React.FC<{ className?: string }> = ({ className = '' }) => {
  return (
    <div
      className={`relative w-full max-w-[600px] select-none ${className}`}
      role="img"
      aria-label="Illustration of JanSetu bridging citizens and government departments for transparent grievance resolution"
    >
      <svg
        viewBox="0 0 540 270"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-auto w-full overflow-visible"
      >
        <defs>
          <linearGradient id="jsBridgeArch" x1="90" y1="180" x2="450" y2="180" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#29B6F6" />
            <stop offset="50%" stopColor="#26A69A" />
            <stop offset="100%" stopColor="#29B6F6" />
          </linearGradient>
          <linearGradient id="jsDeckGrad" x1="55" y1="195" x2="485" y2="195" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#CFD8DC" />
            <stop offset="50%" stopColor="#ECEFF1" />
            <stop offset="100%" stopColor="#CFD8DC" />
          </linearGradient>
          <linearGradient id="jsWaterGrad" x1="270" y1="215" x2="270" y2="262" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#29B6F6" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#263238" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="jsFlowGrad" x1="95" y1="70" x2="445" y2="70" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFB74D" />
            <stop offset="50%" stopColor="#29B6F6" />
            <stop offset="100%" stopColor="#66BB6A" />
          </linearGradient>
          <radialGradient id="jsCenterGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#29B6F6" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#29B6F6" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Restrained atmospheric glow behind JanSetu center */}
        <circle cx="270" cy="145" r="115" fill="url(#jsCenterGlow)" />
        <circle cx="270" cy="145" r="128" stroke="#90A4AE" strokeOpacity="0.14" strokeWidth="1" strokeDasharray="4 6" />

        {/* Stylized river / gap beneath the bridge */}
        <path
          d="M20 226 Q145 215 270 226 T520 226 L520 262 L20 262 Z"
          fill="url(#jsWaterGrad)"
        />
        <path d="M115 240 Q175 233 235 240" stroke="#29B6F6" strokeOpacity="0.28" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M300 245 Q360 238 420 245" stroke="#26A69A" strokeOpacity="0.28" strokeWidth="1.5" strokeLinecap="round" />

        {/* Left Bank (Citizens) & Right Bank (Government) */}
        <path d="M10 202 L128 202 L114 230 L10 230 Z" fill="#37474F" stroke="#90A4AE" strokeOpacity="0.3" strokeWidth="1" />
        <path d="M412 202 L530 202 L530 230 L426 230 Z" fill="#37474F" stroke="#90A4AE" strokeOpacity="0.3" strokeWidth="1" />

        {/* Architectural Bridge: Layered Towers */}
        {/* Left Tower */}
        <rect x="148" y="96" width="12" height="106" rx="2.5" fill="#ECEFF1" fillOpacity="0.95" />
        <rect x="144" y="128" width="20" height="5" rx="1.5" fill="#90A4AE" />
        <rect x="145" y="196" width="18" height="10" rx="2" fill="#90A4AE" />
        <circle cx="154" cy="92" r="4.5" fill="#29B6F6" />

        {/* Right Tower */}
        <rect x="380" y="96" width="12" height="106" rx="2.5" fill="#ECEFF1" fillOpacity="0.95" />
        <rect x="376" y="128" width="20" height="5" rx="1.5" fill="#90A4AE" />
        <rect x="377" y="196" width="18" height="10" rx="2" fill="#90A4AE" />
        <circle cx="386" cy="92" r="4.5" fill="#26A69A" />

        {/* Main Suspension Cables */}
        <path d="M78 194 Q118 148 154 96" stroke="#29B6F6" strokeOpacity="0.7" strokeWidth="2" fill="none" />
        <path d="M154 96 Q270 176 386 96" stroke="url(#jsBridgeArch)" strokeWidth="2.8" fill="none" />
        <path d="M386 96 Q422 148 462 194" stroke="#26A69A" strokeOpacity="0.7" strokeWidth="2" fill="none" />

        {/* Vertical Hanger Cables */}
        <line x1="188" y1="124" x2="188" y2="194" stroke="#90A4AE" strokeOpacity="0.5" strokeWidth="1.3" />
        <line x1="216" y1="138" x2="216" y2="194" stroke="#90A4AE" strokeOpacity="0.55" strokeWidth="1.3" />
        <line x1="243" y1="145" x2="243" y2="194" stroke="#29B6F6" strokeOpacity="0.6" strokeWidth="1.4" />
        <line x1="270" y1="147" x2="270" y2="194" stroke="#26A69A" strokeOpacity="0.7" strokeWidth="1.6" />
        <line x1="297" y1="145" x2="297" y2="194" stroke="#26A69A" strokeOpacity="0.6" strokeWidth="1.4" />
        <line x1="324" y1="138" x2="324" y2="194" stroke="#90A4AE" strokeOpacity="0.55" strokeWidth="1.3" />
        <line x1="352" y1="124" x2="352" y2="194" stroke="#90A4AE" strokeOpacity="0.5" strokeWidth="1.3" />

        {/* Structural Under-Arch */}
        <path
          d="M126 204 Q270 148 414 204"
          stroke="url(#jsBridgeArch)"
          strokeWidth="4.2"
          strokeLinecap="round"
          fill="none"
        />

        {/* Road Deck */}
        <rect x="64" y="191" width="412" height="9" rx="4.5" fill="url(#jsDeckGrad)" />
        <line x1="74" y1="195.5" x2="466" y2="195.5" stroke="#37474F" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="8 6" />

        {/* Center JanSetu Keystone Badge */}
        <rect x="226" y="182" width="88" height="24" rx="12" fill="#263238" stroke="#29B6F6" strokeWidth="1.8" />
        <text
          x="270"
          y="197.5"
          textAnchor="middle"
          fill="#ECEFF1"
          fontSize="10.5"
          fontWeight="700"
          letterSpacing="1.6"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          JANSETU
        </text>

        {/* LEFT SIDE: Citizens */}
        {/* Citizen 1 (foreground) */}
        <circle cx="62" cy="146" r="10.5" fill="#ECEFF1" />
        <path d="M44 191 C44 168 80 168 80 191 Z" fill="#29B6F6" />
        {/* Citizen 2 (right) */}
        <circle cx="94" cy="154" r="8.5" fill="#CFD8DC" />
        <path d="M80 191 C80 172 108 172 108 191 Z" fill="#0288D1" />
        {/* Citizen 3 (left) */}
        <circle cx="34" cy="157" r="8" fill="#CFD8DC" />
        <path d="M21 191 C21 174 47 174 47 191 Z" fill="#455A64" />

        {/* RIGHT SIDE: Government Administration Building */}
        {/* Base & Steps */}
        <rect x="424" y="186" width="92" height="6" rx="1.5" fill="#CFD8DC" />
        {/* Main Facade */}
        <rect x="431" y="134" width="78" height="52" rx="2" fill="#37474F" stroke="#90A4AE" strokeOpacity="0.65" strokeWidth="1.4" />
        {/* Pillars */}
        <rect x="440" y="139" width="6" height="47" fill="#ECEFF1" fillOpacity="0.9" />
        <rect x="456" y="139" width="6" height="47" fill="#ECEFF1" fillOpacity="0.9" />
        <rect x="478" y="139" width="6" height="47" fill="#ECEFF1" fillOpacity="0.9" />
        <rect x="494" y="139" width="6" height="47" fill="#ECEFF1" fillOpacity="0.9" />
        {/* Central Entrance */}
        <rect x="466" y="160" width="8" height="26" rx="1.5" fill="#26A69A" fillOpacity="0.85" />
        {/* Pediment & Roof */}
        <polygon points="425,134 470,110 515,134" fill="#26A69A" fillOpacity="0.24" stroke="#26A69A" strokeWidth="1.6" />
        <rect x="468" y="98" width="4" height="12" rx="1" fill="#26A69A" />
        <circle cx="470" cy="95" r="3.5" fill="#FFB74D" />

        {/* Animated Flowing Connection Arc: CITIZEN -> JANSETU -> GOVERNMENT */}
        <path
          d="M84 114 C155 34, 385 34, 454 102"
          stroke="url(#jsFlowGrad)"
          strokeWidth="2.6"
          strokeDasharray="6 5"
          strokeLinecap="round"
          fill="none"
          className="motion-safe:animate-[js-boot-slide_4s_linear_infinite]"
          style={{ animationName: 'none' }}
        />

        {/* Node 1: Complaint Submitted (Left) */}
        <g transform="translate(70, 86)">
          <rect x="0" y="0" width="32" height="32" rx="9" fill="#263238" stroke="#FFB74D" strokeWidth="1.8" />
          <path d="M10 11 H22 M10 16 H22 M10 21 H17" stroke="#FFB74D" strokeWidth="2" strokeLinecap="round" />
        </g>

        {/* Node 2: Tracked & Routed (Center) */}
        <g transform="translate(252, 40)">
          <circle cx="18" cy="18" r="18" fill="#263238" stroke="#29B6F6" strokeWidth="1.8" />
          <circle cx="18" cy="18" r="11" stroke="#29B6F6" strokeOpacity="0.45" strokeWidth="1.3" className="motion-safe:animate-pulse" />
          <circle cx="18" cy="18" r="5.5" fill="#29B6F6" />
        </g>

        {/* Node 3: Verified Resolution (Right) */}
        <g transform="translate(438, 72)">
          <circle cx="16" cy="16" r="16" fill="#263238" stroke="#66BB6A" strokeWidth="1.8" />
          <path d="M10 16.5 L14 20.5 L22.5 12" stroke="#66BB6A" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>

        {/* Side Labels */}
        <text x="64" y="219" textAnchor="middle" fill="#ECEFF1" fontSize="10" fontWeight="700" letterSpacing="1" fontFamily="system-ui, -apple-system, sans-serif">
          CITIZENS
        </text>
        <text x="470" y="219" textAnchor="middle" fill="#ECEFF1" fontSize="10" fontWeight="700" letterSpacing="1" fontFamily="system-ui, -apple-system, sans-serif">
          GOVERNMENT
        </text>
      </svg>

      {/* Clean unboxed journey legend */}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 text-xs font-medium text-slate-200">
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#FFB74D]" />
          Report Issue
        </span>
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#29B6F6]" />
          Track &amp; Route
        </span>
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#66BB6A]" />
          Verified Resolution
        </span>
      </div>
    </div>
  );
};
