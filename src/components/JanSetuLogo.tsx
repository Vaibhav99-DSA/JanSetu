import React from 'react';

interface JanSetuLogoProps {
  className?: string;
  heightClass?: string;
  variant?: 'full' | 'symbol';
}

/**
 * Official JANSETU brand logo with transparent cutout background.
 * Supports both the full wordmark lockup and the standalone Chakra-bridge symbol.
 */
export const JanSetuLogo: React.FC<JanSetuLogoProps> = ({
  className = '',
  heightClass = 'h-11 sm:h-12',
  variant = 'full',
}) => {
  const src =
    variant === 'symbol'
      ? '/images/jansetu-symbol-transparent.png'
      : '/images/jansetu-logo-transparent.png';

  return (
    <img
      src={src}
      alt="JANSETU — Connecting Citizens, Empowering Governance"
      className={`${heightClass} w-auto object-contain select-none ${className}`}
    />
  );
};
