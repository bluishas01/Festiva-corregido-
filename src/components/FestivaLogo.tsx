import React from 'react';

interface FestivaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  inverted?: boolean;
}

export const FestivaLogo: React.FC<FestivaLogoProps> = ({
  size = 'md',
  showTagline = false,
  inverted = false,
}) => {
  const wordmarkClass =
    size === 'sm' ? 'text-xl' : size === 'lg' ? 'text-3xl' : 'text-2xl';

  return (
    <span className="inline-flex flex-col leading-none whitespace-nowrap shrink-0 select-none">
      <span
        className={`font-display ${wordmarkClass} font-extrabold tracking-[0.06em] ${
          inverted ? 'text-white' : 'text-[#0B0B0D]'
        }`}
      >
        <span className="text-[#E50078]">F</span>
        <span>ESTIVA</span>
      </span>
      {showTagline && (
        <span
          className={`mt-1 text-[11px] font-medium tracking-normal ${
            inverted ? 'text-white/75' : 'text-[#777982]'
          }`}
        >
          Todo para tu evento, sin complicarte.
        </span>
      )}
    </span>
  );
};

interface FestivaMonogramProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'square' | 'circle';
  className?: string;
}

export const FestivaMonogram: React.FC<FestivaMonogramProps> = ({
  size = 'md',
  shape = 'square',
  className = '',
}) => {
  const sizeClass =
    size === 'sm'
      ? 'h-10 w-10 text-xl'
      : size === 'lg'
        ? 'h-16 w-16 text-3xl'
        : size === 'xl'
          ? 'h-20 w-20 text-4xl'
          : 'h-14 w-14 text-2xl';

  const radiusClass =
    shape === 'circle'
      ? 'rounded-full'
      : size === 'sm'
        ? 'rounded-xl'
        : 'rounded-2xl';

  return (
    <div
      aria-hidden="true"
      className={`inline-flex items-center justify-center bg-[#0B0B0D] font-display font-extrabold text-[#E50078] shrink-0 select-none ${sizeClass} ${radiusClass} ${className}`}
    >
      F
    </div>
  );
};
