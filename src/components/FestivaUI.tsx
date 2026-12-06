import React from 'react';

export const FESTIVA_COLORS = {
  black: '#0B0B0D',
  magenta: '#E50078',
  magentaHover: '#C40066',
  magentaSoft: '#FDF0F6',
  bg: '#F2F3F6',
  white: '#FFFFFF',
  gray: '#777982',
  border: '#D9DADF',
  subtle: '#E8E9EE',
} as const;

export const festivaInputClass =
  'w-full min-h-[44px] rounded-xl border border-[#D9DADF] bg-white px-3.5 text-sm text-[#0B0B0D] placeholder:text-[#777982] focus:border-[#E50078] focus:outline-none transition-colors';

export const festivaSelectClass =
  'w-full min-h-[44px] rounded-xl border border-[#D9DADF] bg-white px-3.5 text-sm text-[#0B0B0D] focus:border-[#E50078] focus:outline-none transition-colors';

export const festivaTextareaClass =
  'w-full rounded-xl border border-[#D9DADF] bg-white p-3.5 text-sm text-[#0B0B0D] placeholder:text-[#777982] focus:border-[#E50078] focus:outline-none transition-colors';

interface FestivaCardProps extends React.HTMLAttributes<HTMLDivElement> {
  hoverable?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export const FestivaCard: React.FC<FestivaCardProps> = ({
  hoverable = false,
  padding = 'md',
  className = '',
  children,
  ...rest
}) => {
  const padClass =
    padding === 'none'
      ? ''
      : padding === 'sm'
        ? 'p-4'
        : padding === 'lg'
          ? 'p-6 sm:p-7'
          : 'p-5';

  return (
    <div
      className={`${hoverable ? 'festiva-card-hover' : 'festiva-card'} rounded-3xl ${padClass} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

interface FestivaHighlightSectionProps {
  kicker?: string;
  title: string;
  subtitle?: string;
  rightBadge?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export const FestivaHighlightSection: React.FC<FestivaHighlightSectionProps> = ({
  kicker,
  title,
  subtitle,
  rightBadge,
  children,
  className = '',
}) => {
  return (
    <section
      className={`rounded-3xl bg-[#0B0B0D] p-6 sm:p-7 text-white shadow-[0_14px_32px_rgba(11,11,13,0.14)] ${className}`}
    >
      {(kicker || rightBadge) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {kicker && (
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B8BAC4]">
              {kicker}
            </p>
          )}
          {rightBadge}
        </div>
      )}
      <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-[1.14]">
        {title}
      </h2>
      {subtitle && (
        <p className="mt-2 text-xs sm:text-sm text-[#B8BAC4] leading-relaxed max-w-2xl">
          {subtitle}
        </p>
      )}
      {children && <div className="mt-5">{children}</div>}
    </section>
  );
};

interface FestivaButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'dark' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const FestivaButton: React.FC<FestivaButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  const sizeClass =
    size === 'sm'
      ? 'min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs'
      : size === 'lg'
        ? 'min-h-[50px] rounded-2xl px-7 py-3 text-sm'
        : 'min-h-[44px] rounded-2xl px-5 py-2.5 text-xs sm:text-sm';

  const variantClass =
    variant === 'primary'
      ? 'bg-[#E50078] text-white hover:bg-[#C40066] font-bold'
      : variant === 'secondary'
        ? 'border-[1.5px] border-[#0B0B0D] bg-white text-[#0B0B0D] hover:bg-[#0B0B0D] hover:text-white font-bold'
        : variant === 'dark'
          ? 'bg-[#0B0B0D] text-white hover:bg-[#222228] font-bold'
          : variant === 'danger'
            ? 'border border-red-200 bg-red-50 text-red-800 hover:bg-red-100 font-semibold'
            : 'border border-[#D9DADF] bg-white text-[#0B0B0D] hover:bg-[#F2F3F6] font-semibold';

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-55 whitespace-nowrap ${sizeClass} ${variantClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

interface FestivaSectionHeaderProps {
  kicker?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export const FestivaSectionHeader: React.FC<FestivaSectionHeaderProps> = ({
  kicker,
  title,
  subtitle,
  action,
}) => {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D9DADF] pb-5">
      <div>
        {kicker && (
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#E50078]">
            {kicker}
          </p>
        )}
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-[#0B0B0D]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-xs sm:text-sm text-[#777982] max-w-2xl">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};

export type StatusTone = 'neutral' | 'magenta' | 'dark' | 'success' | 'warning' | 'danger';

const STATUS_TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'border-[#D9DADF] bg-[#F2F3F6] text-[#777982]',
  magenta: 'border-[#E50078]/30 bg-[#FDF0F6] text-[#E50078]',
  dark: 'border-[#0B0B0D] bg-[#0B0B0D] text-white',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  danger: 'border-red-200 bg-red-50 text-red-800',
};

export const FestivaStatusBadge: React.FC<{
  tone?: StatusTone;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'neutral', children, className = '' }) => {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${STATUS_TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
};

export const FestivaStatCard: React.FC<{
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  hint?: string;
  valueTone?: 'default' | 'magenta' | 'success' | 'warning';
}> = ({ label, value, icon, hint, valueTone = 'default' }) => {
  const toneClass =
    valueTone === 'magenta'
      ? 'text-[#E50078]'
      : valueTone === 'success'
        ? 'text-emerald-700'
        : valueTone === 'warning'
          ? 'text-amber-700'
          : 'text-[#0B0B0D]';

  return (
    <div className="festiva-card rounded-2xl p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-[#777982] truncate">{label}</p>
        {icon}
      </div>
      <p className={`mt-2 font-mono text-xl sm:text-2xl font-bold tabular-nums truncate ${toneClass}`}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-[11px] font-semibold text-[#E50078]">{hint}</p>}
    </div>
  );
};
