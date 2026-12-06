import React, { useEffect, useState } from 'react';
import {
  Search,
  Home,
  Music,
  Utensils,
  MapPin,
  CakeSlice,
  Camera,
  CalendarDays,
  Wallet,
  FileText,
  Briefcase,
  Bell,
  ArrowRight,
  Users,
  Check,
  QrCode,
  Store,
  Heart,
  Crown,
  Cake,
  GraduationCap,
  Sparkles,
  Baby,
  PartyPopper,
  Building2,
  Mic2,
  BadgeCheck,
  FileCheck2,
} from 'lucide-react';
import {
  DEMO_DASHBOARD_EVENTS,
  DEMO_DASHBOARD_METRICS,
  EVENT_CATEGORIES,
  formatDateEs,
  formatMXN,
  getCategoryName,
  mergeMarketplaceCategories,
  type AccountType,
  type AppNotification,
  type FestivaEvent,
  type MarketplaceCategory,
  type ProviderProfile,
  type Quote,
} from '../types/festiva';
import { FestivaMonogram } from './FestivaLogo';
import {
  FestivaButton,
  FestivaCard,
  FestivaHighlightSection,
  FestivaStatCard,
} from './FestivaUI';
import { DemoNoticeBanner, EmptyState, ErrorBanner, LoadingSkeleton } from './UIStates';

interface DashboardHomeProps {
  userName: string;
  accountType?: AccountType;
  events: FestivaEvent[];
  quotes: Quote[];
  providerQuotesCount?: number;
  contractsCount?: number;
  providers?: ProviderProfile[];
  categories?: MarketplaceCategory[];
  totalSpentAllEvents: number;
  notifications: AppNotification[];
  isLoading?: boolean;
  errorMessage?: string | null;
  isDemoSession?: boolean;
  onRetry?: () => void;
  onDismissError?: () => void;
  onCreateEvent: (defaultCategory?: string) => void;
  onSelectEvent: (eventId: string) => void;
  onNavigateTab: (tab: string) => void;
  onOpenContracts?: (contractId?: string) => void;
  onSearchMarketplace: (query?: string, categorySlug?: string) => void;
  onMarkNotificationRead: (notifId: string) => void;
}

const STATUS_LABELS: Record<FestivaEvent['status'], string> = {
  planning: 'En planeación',
  confirmed: 'Confirmado',
  in_progress: 'En curso',
  completed: 'Finalizado',
  cancelled: 'Cancelado',
};

const FEATURED_TILES: Array<{
  slug: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { slug: 'salones-jardines', label: 'Salones', icon: Home },
  { slug: 'djs-musica', label: 'Música', icon: Music },
  { slug: 'banquetes-catering', label: 'Banquetes', icon: Utensils },
  { slug: 'decoracion', label: 'Decoración', icon: MapPin },
  { slug: 'pasteles-reposteria', label: 'Pasteles', icon: CakeSlice },
  { slug: 'fotografia-video', label: 'Fotografía', icon: Camera },
];

const EVENT_CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Bodas: Heart,
  'XV años': Crown,
  Cumpleaños: Cake,
  Graduaciones: GraduationCap,
  Bautizos: Sparkles,
  'Baby showers': Baby,
  Despedidas: PartyPopper,
  'Eventos empresariales': Building2,
  'Fiestas privadas': Music,
  Conciertos: Mic2,
  'Eventos sociales': Users,
  'Otro tipo de celebración': CalendarDays,
};

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  userName,
  accountType = 'client',
  events,
  quotes,
  providerQuotesCount = 0,
  contractsCount = 0,
  providers = [],
  categories,
  totalSpentAllEvents,
  notifications,
  isLoading = false,
  errorMessage = null,
  isDemoSession = false,
  onRetry,
  onDismissError,
  onCreateEvent,
  onSelectEvent,
  onNavigateTab,
  onOpenContracts,
  onSearchMarketplace,
  onMarkNotificationRead,
}) => {
  const [showDemoWhenEmpty, setShowDemoWhenEmpty] = useState(true);
  const [roleIntent, setRoleIntent] = useState<'client' | 'provider'>(
    accountType === 'provider' ? 'provider' : 'client'
  );
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (accountType === 'provider') {
      setRoleIntent('provider');
    } else if (accountType === 'client') {
      setRoleIntent('client');
    }
  }, [accountType]);

  if (isLoading) {
    return <LoadingSkeleton variant="dashboard" label="Preparando el resumen de tus planes..." />;
  }

  const isPureProvider = accountType === 'provider';
  const hasRealEvents = events.length > 0;
  const showingDemoData = !hasRealEvents && showDemoWhenEmpty;

  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingEvents = events
    .filter((e) => e.date >= todayIso && e.status !== 'cancelled' && e.status !== 'completed')
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalBudget = events
    .filter((e) => e.status !== 'cancelled')
    .reduce((acc, ev) => acc + (Number(ev.budget) || 0), 0);

  const pendingQuotes = quotes.filter((q) => q.status === 'requested' || q.status === 'quoted');
  const hiredQuotes = quotes.filter((q) => q.status === 'hired');

  const activeServiceCategories = mergeMarketplaceCategories(categories || [])
    .filter((c) => c.active)
    .sort((a, b) => a.order - b.order);

  const realApprovedProviders = providers
    .filter((p) => p.approvalStatus === 'approved' && !p.isDemo)
    .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured))
    .slice(0, 3);

  const derivedAlerts: Array<{
    id: string;
    title: string;
    body: string;
    tab: string;
    contractId?: string;
    isPersisted?: boolean;
  }> = [
    ...notifications
      .filter((n) => !n.read)
      .map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        tab: n.linkTab || (n.type === 'contract' ? 'contracts' : 'dashboard'),
        contractId: n.contractId,
        isPersisted: true,
      })),
    ...quotes
      .filter((q) => q.status === 'quoted')
      .slice(0, 3)
      .map((q) => ({
        id: `q-${q.id}`,
        title: `Nuevo precio de ${q.providerName}`,
        body: `${q.eventName} · ${formatMXN(q.proposedAmount || 0)}`,
        tab: 'quotes',
      })),
  ];

  const displayedEvents = showingDemoData ? DEMO_DASHBOARD_EVENTS : events;

  const kpis = showingDemoData
    ? {
        myEventsCount: DEMO_DASHBOARD_EVENTS.length,
        upcomingCount: DEMO_DASHBOARD_EVENTS.length,
        budgetTotal: DEMO_DASHBOARD_METRICS.totalBudget,
        expensesTotal: DEMO_DASHBOARD_METRICS.registeredExpenses,
        pendingQuotesCount: DEMO_DASHBOARD_METRICS.pendingQuotes,
        hiredCount: DEMO_DASHBOARD_METRICS.hiredProviders,
      }
    : {
        myEventsCount: events.length,
        upcomingCount: upcomingEvents.length,
        budgetTotal: totalBudget,
        expensesTotal: totalSpentAllEvents,
        pendingQuotesCount: pendingQuotes.length,
        hiredCount: hiredQuotes.length,
      };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchMarketplace(searchQuery.trim(), 'all');
  };

  return (
    <div className="space-y-7">
      {errorMessage && (
        <ErrorBanner
          title="No pudimos actualizar todos tus datos"
          message={errorMessage}
          onRetry={onRetry}
          onDismiss={onDismissError}
        />
      )}

      {/* Page 1 Top Section: Search + Role Switcher + Black Hero Card + 6 Category Tiles */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#777982]">
                Hola, <span className="text-[#0B0B0D] font-bold">{userName}</span>
                {isPureProvider
                  ? ' · Modo proveedor'
                  : showingDemoData
                    ? ' · Vista de ejemplo'
                    : ''}
              </p>
            </div>
            {!isPureProvider ? (
              <button
                type="button"
                onClick={() => onNavigateTab('ai')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#E50078] hover:underline whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Asistente FESTIVA
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigateTab('contracts')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#E50078] hover:underline whitespace-nowrap"
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                Contratos PDF ({contractsCount})
              </button>
            )}
          </div>

          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#777982]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Busca salón, DJ, banquete..."
              className="w-full min-h-[50px] rounded-2xl border border-[#D9DADF] bg-white pl-11 pr-24 text-sm text-[#0B0B0D] placeholder:text-[#777982] shadow-xs focus:border-[#E50078] focus:outline-none"
            />
            <button
              type="submit"
              className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] rounded-xl bg-[#0B0B0D] px-3.5 text-xs font-semibold text-white hover:bg-[#222228] transition-colors"
            >
              Buscar
            </button>
          </form>

          {/* Segmented Toggle: Quiero organizar | Soy proveedor */}
          <div className="grid grid-cols-2 rounded-2xl bg-[#E8E9EE] p-1">
            <button
              type="button"
              onClick={() => setRoleIntent('client')}
              className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-all ${
                roleIntent === 'client'
                  ? 'bg-[#0B0B0D] text-white shadow-xs'
                  : 'text-[#0B0B0D]/75 hover:text-[#0B0B0D]'
              }`}
            >
              Quiero organizar
            </button>
            <button
              type="button"
              onClick={() => setRoleIntent('provider')}
              className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-all ${
                roleIntent === 'provider'
                  ? 'bg-[#0B0B0D] text-white shadow-xs'
                  : 'text-[#0B0B0D]/75 hover:text-[#0B0B0D]'
              }`}
            >
              Soy proveedor
            </button>
          </div>

          {/* Black Hero Card */}
          <FestivaHighlightSection
            kicker={roleIntent === 'client' ? 'TODO PARA TU FIESTA' : 'MODO PROVEEDOR'}
            title={
              roleIntent === 'client'
                ? 'Planea tu fiesta en un solo lugar'
                : 'Recibe solicitudes y clientes reales'
            }
          >
            <FestivaButton
              variant="primary"
              size="lg"
              onClick={() => (roleIntent === 'client' ? onCreateEvent() : onNavigateTab('provider'))}
              className="w-full sm:w-auto"
            >
              {roleIntent === 'client' ? 'Crear mi fiesta' : 'Ir a mi portal de proveedor'}
            </FestivaButton>
          </FestivaHighlightSection>

          {/* ¿Qué necesitas? 6 Category Tiles */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B0B0D]">¿Qué necesitas?</h2>
              <button
                type="button"
                onClick={() => onSearchMarketplace('', 'all')}
                className="text-xs font-bold text-[#E50078] hover:underline"
              >
                Ver las 17 categorías →
              </button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              {FEATURED_TILES.map((cat) => {
                const Icon = cat.icon;
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    onClick={() => onSearchMarketplace('', cat.slug)}
                    className="festiva-card-hover flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl p-3 text-center"
                  >
                    <Icon className="h-6 w-6 text-[#E50078]" />
                    <span className="text-xs font-bold text-[#0B0B0D]">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Card matching Page 1 */}
          <FestivaCard padding="sm" className="rounded-2xl flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[#0B0B0D]">
                {isPureProvider ? 'Administra tu negocio' : '¿Ofreces servicios?'}
              </h3>
              <p className="mt-0.5 text-xs text-[#777982]">
                {isPureProvider
                  ? 'Edita paquetes, precios y responde solicitudes'
                  : 'Regístrate como proveedor'}
              </p>
            </div>
            <FestivaButton
              variant="secondary"
              size="md"
              onClick={() => onNavigateTab('provider')}
              className="shrink-0"
            >
              {isPureProvider ? 'Mi portal' : 'Registrarme'}
            </FestivaButton>
          </FestivaCard>
        </div>

        {/* Right Column on Desktop: KPIs + Quick Accesses + Notifications */}
        <aside className="lg:col-span-5 space-y-5">
          {roleIntent === 'provider' ? (
            <div className="grid grid-cols-2 gap-3">
              <FestivaStatCard
                label="Solicitudes recibidas"
                value={providerQuotesCount}
                icon={<FileText className="h-4 w-4 text-[#E50078]" />}
              />
              <FestivaStatCard
                label="Contratos digitales"
                value={contractsCount}
                valueTone="magenta"
                icon={<FileCheck2 className="h-4 w-4 text-[#E50078]" />}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-3">
              <FestivaStatCard
                label="Mis fiestas"
                value={kpis.myEventsCount}
                icon={<CalendarDays className="h-4 w-4 text-[#E50078]" />}
                hint={showingDemoData ? 'Ejemplo' : undefined}
              />
              <FestivaStatCard
                label="Próximas"
                value={kpis.upcomingCount}
                icon={<Sparkles className="h-4 w-4 text-[#E50078]" />}
                hint={showingDemoData ? 'Ejemplo' : undefined}
              />
              <FestivaStatCard
                label="Presupuesto"
                value={formatMXN(kpis.budgetTotal)}
                icon={<Wallet className="h-4 w-4 text-[#E50078]" />}
                hint={showingDemoData ? 'Ejemplo MXN' : undefined}
              />
              <FestivaStatCard
                label="Gastos"
                value={formatMXN(kpis.expensesTotal)}
                valueTone="magenta"
                icon={<Wallet className="h-4 w-4 text-[#0B0B0D]" />}
                hint={showingDemoData ? 'Ejemplo MXN' : undefined}
              />
              <FestivaStatCard
                label="Cotizaciones"
                value={kpis.pendingQuotesCount}
                icon={<FileText className="h-4 w-4 text-[#E50078]" />}
                hint={showingDemoData ? 'Ejemplo' : undefined}
              />
              <FestivaStatCard
                label="Contratados"
                value={kpis.hiredCount}
                valueTone="success"
                icon={<Briefcase className="h-4 w-4 text-emerald-700" />}
                hint={showingDemoData ? 'Ejemplo' : undefined}
              />
            </div>
          )}

          {/* Notifications Panel */}
          <FestivaCard className="rounded-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#D9DADF]">
              <h2 className="font-display text-base font-bold text-[#0B0B0D] flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#E50078]" />
                Notificaciones
              </h2>
              <span className="font-mono text-xs font-bold text-[#777982] tabular-nums">{derivedAlerts.length}</span>
            </div>

            {derivedAlerts.length === 0 ? (
              <p className="mt-3.5 text-xs leading-relaxed text-[#777982]">
                {showingDemoData && !isPureProvider
                  ? 'En el ejemplo no hay avisos reales. Cuando armes una fiesta y pidas precios, aquí te avisaremos.'
                  : 'Todo al día. Aquí verás respuestas, firmas de contratos y confirmaciones.'}
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-[#D9DADF]">
                {derivedAlerts.slice(0, 5).map((alert) => (
                  <li key={alert.id} className="py-3 flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (alert.tab === 'contracts' && onOpenContracts) {
                          onOpenContracts(alert.contractId);
                        } else {
                          onNavigateTab(alert.tab);
                        }
                      }}
                      className="text-left flex-1 min-w-0"
                    >
                      <p className="text-xs font-bold text-[#0B0B0D] truncate">{alert.title}</p>
                      <p className="mt-0.5 text-xs text-[#777982] line-clamp-2">{alert.body}</p>
                    </button>
                    {alert.isPersisted && (
                      <button
                        type="button"
                        onClick={() => onMarkNotificationRead(alert.id)}
                        className="rounded-lg p-1.5 text-[#777982] hover:bg-[#FDF0F6] hover:text-[#E50078] transition-colors"
                        title="Marcar como leída"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </FestivaCard>

          {/* Quick Tools adapted to role */}
          <FestivaCard className="rounded-2xl space-y-2.5">
            <h3 className="text-sm font-bold text-[#0B0B0D]">
              {roleIntent === 'provider' ? 'Accesos de proveedor' : 'Herramientas de tu evento'}
            </h3>
            {(roleIntent === 'provider'
              ? [
                  { tab: 'provider', icon: Briefcase, label: 'Solicitudes y mi negocio' },
                  { tab: 'contracts', icon: FileCheck2, label: 'Contratos digitales PDF' },
                  { tab: 'marketplace', icon: Store, label: 'Ver directorio público' },
                  { tab: 'profile', icon: Users, label: 'Mi perfil comercial' },
                ]
              : [
                  { tab: 'invitations', icon: QrCode, label: 'Invitaciones y QR' },
                  { tab: 'budget', icon: Wallet, label: 'Dinero y pagos en MXN' },
                  { tab: 'quotes', icon: FileText, label: 'Comparar cotizaciones' },
                  { tab: 'contracts', icon: FileCheck2, label: 'Contratos digitales PDF' },
                  { tab: 'ai', icon: Sparkles, label: 'Tu asistente FESTIVA' },
                ]
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() =>
                    item.tab === 'marketplace' ? onSearchMarketplace('', 'all') : onNavigateTab(item.tab)
                  }
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[#D9DADF] bg-[#F2F3F6]/80 px-3.5 py-2 text-xs font-bold text-[#0B0B0D] hover:border-[#E50078]/50 hover:bg-[#FDF0F6]/70 transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#E50078] border border-[#D9DADF] shrink-0">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#777982] shrink-0" />
                </button>
              );
            })}
          </FestivaCard>
        </aside>
      </section>

      {!isPureProvider && !hasRealEvents && (
        <DemoNoticeBanner
          title={
            showingDemoData
              ? 'Vista de ejemplo · Estos datos son solo para que veas cómo funciona'
              : 'Todavía no tienes fiestas guardadas'
          }
          description={
            isDemoSession
              ? 'Estás viendo un ejemplo. Entra a tu cuenta para guardar tus fiestas reales.'
              : showingDemoData
                ? 'Todavía no tienes fiestas. Por ahora ves un ejemplo claro para guiarte.'
                : 'Cuando armes tu primera fiesta, aquí verás tus números reales.'
          }
          actionLabel="Crear mi fiesta"
          onAction={() => onCreateEvent()}
          secondaryLabel={showingDemoData ? 'Ocultar ejemplo' : 'Ver ejemplo'}
          onSecondaryAction={() => setShowDemoWhenEmpty((prev) => !prev)}
        />
      )}

      {/* Tus fiestas / Planes (hidden in pure provider mode unless user toggled Quiero organizar) */}
      {(!isPureProvider || roleIntent === 'client') && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-[#0B0B0D]">
                {showingDemoData ? 'Fiestas de ejemplo' : 'Tus próximas fiestas'}
              </h2>
              {showingDemoData && (
                <p className="text-xs text-[#777982]">Solo son ejemplos para mostrarte cómo funciona.</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('events')}
              className="inline-flex min-h-[40px] items-center gap-1 text-xs font-bold text-[#E50078] hover:underline whitespace-nowrap shrink-0"
            >
              Ver Mis fiestas
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {!hasRealEvents && !showingDemoData ? (
            <EmptyState
              icon={CalendarDays}
              title="Todavía no tienes fiestas"
              description="¿Qué vamos a celebrar? Empieza un plan para organizar fechas, gastos, invitados e invitaciones con QR."
              actionLabel="Crear mi fiesta"
              onAction={() => onCreateEvent()}
              secondaryLabel="Ver ejemplo"
              onSecondaryAction={() => setShowDemoWhenEmpty(true)}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {displayedEvents.map((ev) => {
                const isDemo = 'isDemo' in ev && ev.isDemo;
                return (
                  <article
                    key={ev.id}
                    onClick={() => (isDemo ? onNavigateTab('events') : onSelectEvent(ev.id))}
                    className="festiva-card-hover group cursor-pointer overflow-hidden rounded-3xl"
                  >
                    <div className="h-40 overflow-hidden bg-[#E8E9EE]">
                      <img
                        src={ev.coverImage || '/src/assets/images/festiva_hero_garden_1795774237814.jpg'}
                        alt={ev.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-5">
                      <p className="text-xs font-medium text-[#777982] truncate">
                        {ev.category} · {STATUS_LABELS[ev.status]}
                        {isDemo ? ' · Demostración' : ''}
                      </p>
                      <h3 className="mt-1 text-base font-bold text-[#0B0B0D] truncate">{ev.name}</h3>
                      <div className="mt-3 space-y-1.5 text-xs text-[#777982]">
                        <p className="flex items-center gap-1.5">
                          <CalendarDays className="h-3.5 w-3.5 text-[#E50078] shrink-0" />
                          <span>{formatDateEs(ev.date)}</span>
                          {ev.time && <span>· {ev.time} hrs</span>}
                        </p>
                        <p className="flex items-center gap-1.5 truncate">
                          <MapPin className="h-3.5 w-3.5 text-[#777982] shrink-0" />
                          <span className="truncate">
                            {ev.location}
                            {ev.city ? `, ${ev.city}` : ''}
                          </span>
                        </p>
                        <div className="pt-3 flex items-center justify-between border-t border-[#D9DADF] mt-3">
                          <span className="inline-flex items-center gap-1.5 tabular-nums text-[#777982]">
                            <Users className="h-3.5 w-3.5" />
                            {ev.estimatedGuests} invitados
                          </span>
                          <span className="font-mono font-bold text-[#0B0B0D] tabular-nums">
                            {formatMXN(ev.budget)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Real Approved Providers */}
      <FestivaCard padding="md" className="sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B0B0D]">Ideas para tu fiesta</h2>
            <p className="text-xs text-[#777982]">
              {realApprovedProviders.length > 0
                ? 'Negocios reales en Guanajuato listos para darte precio.'
                : 'Aquí aparecerán negocios reales en cuanto se sumen y aprueben en FESTIVA.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSearchMarketplace('', 'all')}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-bold text-[#E50078] hover:underline whitespace-nowrap shrink-0"
          >
            Explorar todo
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {realApprovedProviders.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {realApprovedProviders.map((prov) => (
              <article
                key={prov.id}
                onClick={() => onSearchMarketplace(prov.businessName, 'all')}
                className="festiva-card-hover group cursor-pointer rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {prov.coverImage ? (
                    <img
                      src={prov.coverImage}
                      alt={prov.businessName}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded-xl border border-[#D9DADF] object-cover shrink-0"
                    />
                  ) : (
                    <FestivaMonogram size="md" shape="square" />
                  )}
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-[11px] font-medium text-[#E50078] truncate">
                      <BadgeCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>{getCategoryName(prov.categoryId, activeServiceCategories)}</span>
                    </p>
                    <h3 className="mt-0.5 text-sm font-bold text-[#0B0B0D] truncate">{prov.businessName}</h3>
                    <p className="mt-0.5 text-xs font-bold text-[#0B0B0D] tabular-nums">
                      Desde {formatMXN(prov.priceFrom)}
                    </p>
                  </div>
                </div>
                <span className="min-h-[36px] inline-flex items-center rounded-xl border-[1.5px] border-[#0B0B0D] px-3.5 text-xs font-bold text-[#0B0B0D] shrink-0">
                  Ver
                </span>
              </article>
            ))}
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#D9DADF] bg-[#F2F3F6] p-4">
            <div className="flex items-start gap-3">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#FDF0F6] text-[#E50078] shrink-0">
                <Store className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-bold text-[#0B0B0D]">Todavía no hay negocios reales aquí</p>
                <p className="mt-0.5 text-xs text-[#777982]">
                  No inventamos proveedores reales. Puedes ver los ejemplos en Explorar o registrar tu negocio.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <FestivaButton variant="secondary" size="sm" onClick={() => onSearchMarketplace('', 'all')}>
                Ver ejemplos
              </FestivaButton>
              <FestivaButton variant="primary" size="sm" onClick={() => onNavigateTab('provider')}>
                Soy proveedor
              </FestivaButton>
            </div>
          </div>
        )}
      </FestivaCard>

      {/* Event Types Quick Start */}
      {!isPureProvider && (
        <FestivaCard padding="md" className="sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B0B0D]">¿Qué vamos a celebrar?</h2>
              <p className="text-xs text-[#777982]">Elige un tipo de fiesta para empezar en segundos</p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#777982] tabular-nums">{EVENT_CATEGORIES.length} tipos</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {EVENT_CATEGORIES.map((category) => {
              const Icon = EVENT_CATEGORY_ICONS[category] || CalendarDays;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => onCreateEvent(category)}
                  className="group flex min-h-[46px] items-center gap-2.5 rounded-2xl border border-[#D9DADF] bg-[#F2F3F6]/80 px-3 py-2 text-left text-xs font-bold text-[#0B0B0D] hover:border-[#E50078]/50 hover:bg-[#FDF0F6]/70 transition-colors"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#E50078] border border-[#D9DADF] shrink-0">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate flex-1">{category}</span>
                </button>
              );
            })}
          </div>
        </FestivaCard>
      )}
    </div>
  );
};
