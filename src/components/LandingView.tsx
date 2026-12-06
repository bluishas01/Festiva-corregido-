import React, { useState } from 'react';
import {
  Bell,
  Search,
  Home,
  Music,
  Utensils,
  MapPin,
  CakeSlice,
  Camera,
  CalendarDays,
  User,
  QrCode,
  Sparkles,
  Store,
  Wallet,
  ArrowRight,
  X,
  Briefcase,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import { PWAInstallButton } from './PWAControls';
import { FestivaLogo, FestivaMonogram } from './FestivaLogo';
import { FestivaButton, FestivaCard, FestivaHighlightSection } from './FestivaUI';
import {
  DEMO_PROVIDERS,
  formatMXN,
  getCategoryName,
  type AccountType,
  type ProviderProfile,
} from '../types/festiva';

interface LandingViewProps {
  onOpenAuth: (mode: 'login' | 'register', accountType?: AccountType) => void;
  onExploreMarketplace: (initialQuery?: string, initialCategory?: string) => void;
  onExploreDemoWorkspace?: () => void;
  approvedProviders: ProviderProfile[];
}

const FEATURED_CATEGORIES: Array<{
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

export const LandingView: React.FC<LandingViewProps> = ({
  onOpenAuth,
  onExploreMarketplace,
  onExploreDemoWorkspace,
  approvedProviders,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showBellInfo, setShowBellInfo] = useState(false);

  const realApproved = approvedProviders.filter((p) => !p.isDemo);
  const showcaseList = realApproved.length > 0 ? realApproved.slice(0, 4) : DEMO_PROVIDERS;
  const showingDemo = realApproved.length === 0;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onExploreMarketplace(searchQuery.trim(), 'all');
  };

  return (
    <div className="min-h-screen bg-[#F2F3F6] text-[#0B0B0D] pb-24 lg:pb-0">
      {/* Top Bar */}
      <header className="sticky top-0 z-35 border-b border-[#D9DADF] bg-[#F2F3F6]/95 backdrop-blur-md pt-safe">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 h-14 sm:h-16">
          <a href="#inicio" className="shrink-0">
            <FestivaLogo size="md" />
          </a>

          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#777982]">
            <button
              type="button"
              onClick={() => onExploreMarketplace()}
              className="hover:text-[#0B0B0D] transition-colors whitespace-nowrap shrink-0"
            >
              Explorar
            </button>
            {onExploreDemoWorkspace && (
              <button
                type="button"
                onClick={onExploreDemoWorkspace}
                className="hover:text-[#0B0B0D] transition-colors whitespace-nowrap shrink-0"
              >
                Mis eventos
              </button>
            )}
            <a href="#herramientas" className="hover:text-[#0B0B0D] transition-colors whitespace-nowrap shrink-0">
              Qué incluye
            </a>
          </nav>

          <div className="relative flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton variant="compact" />
            </div>
            <button
              type="button"
              onClick={() => setShowBellInfo((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#D9DADF] bg-white text-[#0B0B0D] shadow-xs hover:bg-[#E8E9EE] transition-colors"
              aria-label="Notificaciones"
            >
              <Bell className="h-4 w-4" />
            </button>
            <FestivaButton
              variant="secondary"
              size="sm"
              onClick={() => onOpenAuth('login')}
              className="hidden sm:inline-flex min-h-[40px]"
            >
              Inicia sesión
            </FestivaButton>

            {showBellInfo && (
              <div className="absolute right-0 top-12 z-40 w-72 rounded-2xl border border-[#D9DADF] bg-white p-4 shadow-xl">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#0B0B0D]">Notificaciones</p>
                  <button
                    type="button"
                    onClick={() => setShowBellInfo(false)}
                    className="rounded-lg p-1 text-[#777982] hover:text-[#0B0B0D]"
                    aria-label="Cerrar"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-2 text-xs text-[#777982] leading-relaxed">
                  Entra a tu cuenta para recibir avisos en vivo cuando los proveedores te manden precios o tus invitados confirmen asistencia.
                </p>
                <FestivaButton
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setShowBellInfo(false);
                    onOpenAuth('login');
                  }}
                  className="mt-3 w-full"
                >
                  Iniciar sesión
                </FestivaButton>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* NEW WELCOME SCREEN HERO CARD (FESTIVA - Rediseño de Experiencia Inicial) */}
      <section className="mx-auto max-w-5xl px-4 sm:px-6 pt-8 sm:pt-12 pb-6">
        <div className="rounded-3xl border border-[#D9DADF] bg-white p-6 sm:p-10 shadow-xl space-y-8 text-center">
          <div className="mx-auto flex flex-col items-center space-y-3">
            <FestivaLogo size="lg" />
            <p className="text-xs sm:text-sm font-bold uppercase tracking-[0.1em] text-[#E50078]">
              Todo para crear eventos extraordinarios
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-[#0B0B0D] tracking-tight">
              ¿Cómo quieres utilizar FESTIVA?
            </h1>
            <p className="text-sm sm:text-base text-[#777982] max-w-xl">
              Selecciona tu perfil para acceder a herramientas especializadas con total independencia y seguridad.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 text-left">
            {/* Option A: SOY ORGANIZADOR */}
            <div
              onClick={() => onOpenAuth('register', 'client')}
              className="group cursor-pointer rounded-2xl border-2 border-[#D9DADF] bg-[#F2F3F6]/60 p-6 sm:p-7 transition-all hover:border-[#E50078] hover:bg-[#FDF0F6] hover:shadow-lg flex flex-col justify-between"
            >
              <div className="space-y-3">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B0B0D] text-white group-hover:bg-[#E50078] transition-colors">
                  <CalendarDays className="h-6 w-6" />
                </span>
                <h3 className="font-display text-xl font-bold text-[#0B0B0D]">SOY ORGANIZADOR</h3>
                <p className="text-sm text-[#777982] leading-relaxed">
                  Encuentra servicios, compara opciones y organiza tu evento.
                </p>
              </div>
              <div className="mt-6 flex items-center justify-between pt-4 border-t border-[#D9DADF] group-hover:border-[#E50078]/30">
                <span className="text-xs font-bold text-[#0B0B0D]">Comenzar como organizador</span>
                <ArrowRight className="h-4 w-4 text-[#E50078] transition-transform group-hover:translate-x-1" />
              </div>
            </div>

            {/* Option B: SOY PROVEEDOR DE SERVICIOS */}
            <div
              onClick={() => onOpenAuth('register', 'provider')}
              className="group cursor-pointer rounded-2xl border-2 border-[#D9DADF] bg-[#F2F3F6]/60 p-6 sm:p-7 transition-all hover:border-[#E50078] hover:bg-[#FDF0F6] hover:shadow-lg flex flex-col justify-between"
            >
              <div className="space-y-3">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B0B0D] text-white group-hover:bg-[#E50078] transition-colors">
                  <Briefcase className="h-6 w-6" />
                </span>
                <h3 className="font-display text-xl font-bold text-[#0B0B0D]">SOY PROVEEDOR DE SERVICIOS</h3>
                <p className="text-sm text-[#777982] leading-relaxed">
                  Publica tus servicios, encuentra clientes y administra tu negocio.
                </p>
              </div>
              <div className="mt-6 flex items-center justify-between pt-4 border-t border-[#D9DADF] group-hover:border-[#E50078]/30">
                <span className="text-xs font-bold text-[#0B0B0D]">Registrar mi negocio</span>
                <ArrowRight className="h-4 w-4 text-[#E50078] transition-transform group-hover:translate-x-1" />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-2 border-t border-[#D9DADF] text-xs text-[#777982]">
            <span>¿Ya tienes cuenta?</span>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="font-bold text-[#E50078] hover:underline"
            >
              Inicia sesión aquí
            </button>
            {onExploreDemoWorkspace && (
              <>
                <span>·</span>
                <button
                  type="button"
                  onClick={onExploreDemoWorkspace}
                  className="font-bold text-[#0B0B0D] hover:underline"
                >
                  Ver ejemplo de fiestas
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      <main id="inicio" className="mx-auto max-w-6xl px-4 sm:px-6 pt-2 pb-12 space-y-8">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            {/* Search input */}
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

            {/* ¿Qué necesitas? 6 Category Tiles */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#0B0B0D]">¿Qué necesitas?</h2>
                <button
                  type="button"
                  onClick={() => onExploreMarketplace()}
                  className="text-xs font-bold text-[#E50078] hover:underline"
                >
                  Ver las 17 categorías →
                </button>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 xl:grid-cols-6 gap-3">
                {FEATURED_CATEGORIES.map((cat) => {
                  const Icon = cat.icon;
                  return (
                    <button
                      key={cat.slug}
                      type="button"
                      onClick={() => onExploreMarketplace('', cat.slug)}
                      className="festiva-card-hover flex min-h-[96px] flex-col items-center justify-center gap-2.5 rounded-2xl p-3 text-center bg-white border border-[#D9DADF]"
                    >
                      <Icon className="h-6 w-6 text-[#E50078]" />
                      <span className="text-xs font-bold text-[#0B0B0D]">{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Desktop Right Showcase Column */}
          <aside id="herramientas" className="lg:col-span-5 space-y-5">
            <div className="festiva-card overflow-hidden rounded-3xl bg-white border border-[#D9DADF]">
              <div className="relative h-56 sm:h-64 bg-[#0B0B0D]">
                <img
                  src="/src/assets/images/festiva_hero_garden_1795774237814.jpg"
                  alt="Celebración organizada con FESTIVA"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover opacity-90"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0D]/90 via-[#0B0B0D]/25 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 text-white">
                  <p className="text-xs font-medium text-white/80">Acámbaro, Guanajuato y todo México</p>
                  <p className="mt-1 font-display text-lg font-bold leading-snug">
                    Todo para tu evento, sin complicarte.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 p-4">
                {[
                  { icon: CalendarDays, title: 'Planes y tareas', sub: 'Fechas y horarios' },
                  { icon: Wallet, title: 'Cuentas en MXN', sub: 'Anticipos y saldos' },
                  { icon: QrCode, title: 'Invitaciones QR', sub: 'WhatsApp y RSVP' },
                  { icon: Sparkles, title: 'Asistente FESTIVA', sub: 'Calcula comida y gastos' },
                ].map((f) => {
                  const Icon = f.icon;
                  return (
                    <div key={f.title} className="rounded-2xl bg-[#F2F3F6] p-3">
                      <Icon className="h-4 w-4 text-[#E50078]" />
                      <p className="mt-2 text-xs font-bold text-[#0B0B0D]">{f.title}</p>
                      <p className="text-[11px] text-[#777982]">{f.sub}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Compact Provider List Preview */}
            <FestivaCard className="space-y-3 bg-white border border-[#D9DADF]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0B0B0D]">
                    {showingDemo ? 'Ideas de muestra' : 'Proveedores verificados'}
                  </h2>
                  <p className="text-xs text-[#777982]">
                    {showingDemo
                      ? 'Ejemplos ilustrativos mientras se suman más negocios locales.'
                      : 'Listos para mandarte cotización en MXN.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onExploreMarketplace()}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#E50078] hover:underline whitespace-nowrap"
                >
                  Explorar
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-2.5">
                {showcaseList.slice(0, 3).map((prov) => (
                  <div
                    key={prov.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#D9DADF] bg-[#F2F3F6]/70 p-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FestivaMonogram size="sm" shape="square" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0B0B0D] truncate">{prov.businessName}</p>
                        <p className="text-[11px] text-[#777982] truncate">
                          {getCategoryName(prov.categoryId)} · {prov.city}
                        </p>
                        <p className="text-xs font-bold text-[#0B0B0D] tabular-nums">
                          Desde {formatMXN(prov.priceFrom)}
                        </p>
                      </div>
                    </div>
                    <FestivaButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onExploreMarketplace(prov.businessName)}
                      className="shrink-0"
                    >
                      Ver
                    </FestivaButton>
                  </div>
                ))}
              </div>
            </FestivaCard>
          </aside>
        </section>
      </main>

      <footer className="hidden lg:block border-t border-[#D9DADF] bg-white py-6">
        <div className="mx-auto max-w-6xl px-6 flex items-center justify-between gap-4 text-xs text-[#777982]">
          <div className="flex items-center gap-2.5">
            <FestivaLogo size="sm" />
            <span>·</span>
            <span>Tú imagina. Nosotros te ayudamos a organizarlo. · Acámbaro, Guanajuato</span>
          </div>
          <div className="flex items-center gap-5 font-semibold text-[#0B0B0D]">
            <button type="button" onClick={() => onExploreMarketplace()} className="hover:text-[#E50078]">
              Explorar
            </button>
            <button type="button" onClick={() => onOpenAuth('login')} className="hover:text-[#E50078]">
              Iniciar sesión
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile 4-tab Bottom Bar */}
      <nav
        aria-label="Navegación móvil"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-[#D9DADF] bg-white/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex min-h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#E50078]"
        >
          <Home className="h-5 w-5" />
          <span>Inicio</span>
        </button>
        <button
          type="button"
          onClick={() => onExploreMarketplace()}
          className="flex min-h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-medium text-[#777982] hover:text-[#0B0B0D]"
        >
          <Store className="h-5 w-5" />
          <span>Explorar</span>
        </button>
        <button
          type="button"
          onClick={() => (onExploreDemoWorkspace ? onExploreDemoWorkspace() : onOpenAuth('register'))}
          className="flex min-h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-medium text-[#777982] hover:text-[#0B0B0D]"
        >
          <CalendarDays className="h-5 w-5" />
          <span>Mis fiestas</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenAuth('login')}
          className="flex min-h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-medium text-[#777982] hover:text-[#0B0B0D]"
        >
          <User className="h-5 w-5" />
          <span>Perfil</span>
        </button>
      </nav>
    </div>
  );
};
