import React from 'react';
import { AlertCircle, Info, RefreshCw, X } from 'lucide-react';
import { FestivaButton } from './FestivaUI';

interface LoadingSkeletonProps {
  variant?: 'dashboard' | 'cards' | 'list' | 'page';
  label?: string;
}

export const LoadingSkeleton: React.FC<LoadingSkeletonProps> = ({
  variant = 'dashboard',
  label = 'Un momento, estamos preparando todo...',
}) => {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-label={label}>
      <div className="flex items-center justify-between border-b border-[#D9DADF] pb-5">
        <div className="space-y-2.5">
          <div className="h-3 w-28 rounded-md bg-[#D9DADF]" />
          <div className="h-7 w-56 rounded-lg bg-[#D9DADF]" />
          <div className="h-3.5 w-72 max-w-full rounded-md bg-[#E8E9EE]" />
        </div>
        <div className="h-11 w-36 rounded-2xl bg-[#D9DADF]" />
      </div>

      {variant === 'dashboard' && (
        <>
          <div className="h-36 rounded-3xl bg-[#0B0B0D]/10" />
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="rounded-2xl border border-[#D9DADF] bg-white p-4 space-y-3">
                <div className="mx-auto h-6 w-6 rounded-lg bg-[#FDF0F6]" />
                <div className="mx-auto h-3 w-16 rounded bg-[#F2F3F6]" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {Array.from({ length: 2 }).map((_, idx) => (
                <div key={idx} className="overflow-hidden rounded-2xl border border-[#D9DADF] bg-white">
                  <div className="h-36 bg-[#E8E9EE]" />
                  <div className="p-5 space-y-2.5">
                    <div className="h-3 w-32 rounded bg-[#F2F3F6]" />
                    <div className="h-5 w-48 rounded bg-[#D9DADF]" />
                    <div className="h-3 w-40 rounded bg-[#F2F3F6]" />
                  </div>
                </div>
              ))}
            </div>
            <div className="lg:col-span-4 rounded-2xl border border-[#D9DADF] bg-white p-5 space-y-3">
              <div className="h-5 w-36 rounded bg-[#D9DADF]" />
              <div className="h-12 w-full rounded-xl bg-[#F2F3F6]" />
              <div className="h-12 w-full rounded-xl bg-[#F2F3F6]" />
            </div>
          </div>
        </>
      )}

      {variant === 'cards' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="overflow-hidden rounded-2xl border border-[#D9DADF] bg-white">
              <div className="aspect-[4/3] bg-[#E8E9EE]" />
              <div className="p-5 space-y-2.5">
                <div className="h-3 w-24 rounded bg-[#F2F3F6]" />
                <div className="h-5 w-44 rounded bg-[#D9DADF]" />
                <div className="h-3.5 w-32 rounded bg-[#F2F3F6]" />
              </div>
            </div>
          ))}
        </div>
      )}

      {(variant === 'list' || variant === 'page') && (
        <div className="rounded-2xl border border-[#D9DADF] bg-white p-6 space-y-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-14 w-full rounded-xl bg-[#F2F3F6]" />
          ))}
        </div>
      )}

      <p className="text-xs text-[#777982]">{label}</p>
    </div>
  );
};

interface EmptyStateProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
}) => {
  return (
    <div className="festiva-card rounded-3xl p-8 sm:p-10 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDF0F6] text-[#E50078]">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="mt-4 font-display text-xl font-bold text-[#0B0B0D]">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-[#777982] max-w-md mx-auto">{description}</p>
      {(actionLabel || secondaryLabel) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && onAction && (
            <FestivaButton variant="primary" size="md" onClick={onAction}>
              {actionLabel}
            </FestivaButton>
          )}
          {secondaryLabel && onSecondaryAction && (
            <FestivaButton variant="secondary" size="md" onClick={onSecondaryAction}>
              {secondaryLabel}
            </FestivaButton>
          )}
        </div>
      )}
    </div>
  );
};

interface ErrorBannerProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({
  title = 'Algo salió mal',
  message,
  onRetry,
  onDismiss,
}) => {
  return (
    <div
      role="alert"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3.5 text-sm text-red-900"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
        <div>
          <p className="font-semibold text-xs text-red-950">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-red-800">{message}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100/70 transition-colors whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Intentar de nuevo
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-red-700 hover:bg-red-100/70 transition-colors"
            aria-label="Cerrar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
};

interface DemoNoticeBannerProps {
  title?: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

export const DemoNoticeBanner: React.FC<DemoNoticeBannerProps> = ({
  title = 'Vista de ejemplo · No es un evento real',
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
}) => {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 rounded-2xl border border-[#D9DADF] bg-white px-4 py-3.5 shadow-[0_2px_8px_rgba(11,11,13,0.04)]">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FDF0F6] text-[#E50078]">
          <Info className="h-4 w-4" />
        </div>
        <div>
          <p className="text-xs font-bold text-[#0B0B0D]">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-[#777982]">{description}</p>
        </div>
      </div>
      {(actionLabel || secondaryLabel) && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {secondaryLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[#D9DADF] bg-white px-3.5 py-2 text-xs font-semibold text-[#0B0B0D] hover:bg-[#F2F3F6] transition-colors whitespace-nowrap"
            >
              {secondaryLabel}
            </button>
          )}
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#E50078] px-4 py-2 text-xs font-bold text-white hover:bg-[#C40066] transition-colors whitespace-nowrap"
            >
              {actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
