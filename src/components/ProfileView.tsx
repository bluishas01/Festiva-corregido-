import React, { useState } from 'react';
import {
  ChevronRight,
  Save,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  Wallet,
  Bell,
  Sparkles,
  FileText,
  FileCheck2,
  Briefcase,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { FestivaMonogram } from './FestivaLogo';
import {
  FestivaButton,
  FestivaCard,
  FestivaHighlightSection,
  festivaInputClass,
  festivaSelectClass,
} from './FestivaUI';
import type { AccountType, AppNotification } from '../types/festiva';

interface ProfileViewProps {
  onNavigateTab?: (tab: string) => void;
  notifications?: AppNotification[];
}

const ROLE_LABELS: Record<AccountType, string> = {
  client: 'Organizador',
  provider: 'Proveedor',
  both: 'Organizador y proveedor',
};

export const ProfileView: React.FC<ProfileViewProps> = ({
  onNavigateTab,
  notifications = [],
}) => {
  const { user, profile, isAdminServerVerified, updateUserProfile, sendPasswordReset, logout } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName || user?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [city, setCity] = useState(profile?.city || 'Acámbaro');
  const [stateName, setStateName] = useState(profile?.state || 'Guanajuato');
  const [accountType, setAccountType] = useState<AccountType>(profile?.accountType || 'client');
  const [saving, setSaving] = useState(false);
  const [switchingProvider, setSwitchingProvider] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [openSection, setOpenSection] = useState<'datos' | 'pagos' | 'notifs' | 'ayuda' | null>(null);

  const activeRole = profile?.accountType || accountType;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await updateUserProfile({
        displayName,
        phone,
        city,
        state: stateName,
        accountType,
      });
      setMessage('¡Listo! Guardamos tus cambios.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!user?.email) return;
    await sendPasswordReset(user.email);
    setMessage(`Te mandamos un correo a ${user.email} para cambiar tu contraseña.`);
  };

  const handleSwitchToProvider = async () => {
    setSwitchingProvider(true);
    try {
      if (activeRole === 'client') {
        await updateUserProfile({ accountType: 'both' });
        setAccountType('both');
      }
      onNavigateTab?.('provider');
    } finally {
      setSwitchingProvider(false);
    }
  };

  const toggleSection = (key: 'datos' | 'pagos' | 'notifs' | 'ayuda') => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-[#0B0B0D]">Perfil</h1>
      </div>

      {/* User Header matching Page 6 */}
      <div className="flex items-center gap-4">
        <FestivaMonogram size="lg" shape="circle" />
        <div className="min-w-0">
          <h2 className="font-display text-xl font-extrabold text-[#0B0B0D] truncate">
            {profile?.displayName || user?.displayName || 'Tu nombre'}
          </h2>
          <p className="text-sm text-[#777982] flex flex-wrap items-center gap-2">
            <span>{ROLE_LABELS[activeRole]}</span>
            {isAdminServerVerified && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#E50078]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Administración
              </span>
            )}
          </p>
        </div>
      </div>

      {message && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Grouped White List Card matching Page 6 */}
      <FestivaCard padding="none" className="overflow-hidden divide-y divide-[#D9DADF]">
        {/* Row 1: Mis datos */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('datos')}
            className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#F2F3F6]/70 transition-colors"
          >
            <span className="text-sm sm:text-base font-bold text-[#0B0B0D]">Mis datos</span>
            <ChevronRight
              className={`h-5 w-5 text-[#777982] transition-transform ${
                openSection === 'datos' ? 'rotate-90 text-[#E50078]' : ''
              }`}
            />
          </button>

          {openSection === 'datos' && (
            <form onSubmit={handleSave} className="border-t border-[#D9DADF] bg-[#F2F3F6]/70 p-5 space-y-4">
              <div className="text-xs text-[#777982]">
                Correo de cuenta: <strong className="text-[#0B0B0D]">{user?.email}</strong>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#0B0B0D] mb-1.5">Tu nombre</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className={festivaInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B0B0D] mb-1.5">Teléfono o WhatsApp</label>
                  <input
                    type="tel"
                    maxLength={30}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Ej. 417 123 4567"
                    className={festivaInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B0B0D] mb-1.5">Ciudad</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className={festivaInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B0B0D] mb-1.5">Estado</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className={festivaInputClass}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B0B0D] mb-1.5">¿Cómo usas FESTIVA?</label>
                <select
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as AccountType)}
                  className={festivaSelectClass}
                >
                  <option value="client">Organizo mis eventos</option>
                  <option value="provider">Ofrezco servicios para fiestas</option>
                  <option value="both">Las dos cosas</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <FestivaButton type="submit" variant="primary" size="md" disabled={saving}>
                  <Save className="h-4 w-4" />
                  {saving ? 'Guardando...' : 'Guardar'}
                </FestivaButton>
                <FestivaButton type="button" variant="ghost" size="md" onClick={handleResetPassword}>
                  <KeyRound className="h-3.5 w-3.5 text-[#777982]" />
                  Cambiar contraseña
                </FestivaButton>
              </div>
            </form>
          )}
        </div>

        {/* Row 2: Métodos de pago */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('pagos')}
            className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#F2F3F6]/70 transition-colors"
          >
            <span className="text-sm sm:text-base font-bold text-[#0B0B0D]">Métodos de pago</span>
            <ChevronRight
              className={`h-5 w-5 text-[#777982] transition-transform ${
                openSection === 'pagos' ? 'rotate-90 text-[#E50078]' : ''
              }`}
            />
          </button>

          {openSection === 'pagos' && (
            <div className="border-t border-[#D9DADF] bg-[#F2F3F6]/70 p-5 space-y-3 text-xs text-[#777982]">
              <p className="leading-relaxed">
                Lleva el registro de tus <strong className="text-[#0B0B0D]">transferencias SPEI</strong> y pagos en <strong className="text-[#0B0B0D]">efectivo</strong> en MXN dentro de cada fiesta. Los pagos con tarjeta en línea se activarán cuando conectemos la pasarela de cobro.
              </p>
              {onNavigateTab && activeRole !== 'provider' && (
                <FestivaButton variant="secondary" size="sm" onClick={() => onNavigateTab('budget')}>
                  <Wallet className="h-3.5 w-3.5" />
                  Ir a mi presupuesto y pagos
                </FestivaButton>
              )}
            </div>
          )}
        </div>

        {/* Row 3: Notificaciones */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('notifs')}
            className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#F2F3F6]/70 transition-colors"
          >
            <span className="text-sm sm:text-base font-bold text-[#0B0B0D]">
              Notificaciones{unreadCount > 0 ? ` (${unreadCount})` : ''}
            </span>
            <ChevronRight
              className={`h-5 w-5 text-[#777982] transition-transform ${
                openSection === 'notifs' ? 'rotate-90 text-[#E50078]' : ''
              }`}
            />
          </button>

          {openSection === 'notifs' && (
            <div className="border-t border-[#D9DADF] bg-[#F2F3F6]/70 p-5 space-y-3 text-xs text-[#777982]">
              <p>
                {unreadCount > 0
                  ? `Tienes ${unreadCount} avisos sin leer en tu inicio.`
                  : 'Estás al día. Aquí te avisamos cuando un proveedor te responda o un invitado confirme.'}
              </p>
              {onNavigateTab && (
                <FestivaButton variant="secondary" size="sm" onClick={() => onNavigateTab('dashboard')}>
                  <Bell className="h-3.5 w-3.5" />
                  Ver avisos en Inicio
                </FestivaButton>
              )}
            </div>
          )}
        </div>

        {/* Row 4: Ayuda */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('ayuda')}
            className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#F2F3F6]/70 transition-colors"
          >
            <span className="text-sm sm:text-base font-bold text-[#0B0B0D]">Ayuda</span>
            <ChevronRight
              className={`h-5 w-5 text-[#777982] transition-transform ${
                openSection === 'ayuda' ? 'rotate-90 text-[#E50078]' : ''
              }`}
            />
          </button>

          {openSection === 'ayuda' && (
            <div className="border-t border-[#D9DADF] bg-[#F2F3F6]/70 p-5 space-y-3">
              <p className="text-xs text-[#777982]">
                {activeRole === 'provider'
                  ? 'Accesos rápidos para tu negocio, cotizaciones recibidas y contratos PDF.'
                  : '¿Necesitas calcular comida, repartir tu presupuesto o revisar tus cotizaciones?'}
              </p>
              <div className="flex flex-wrap gap-2.5">
                {onNavigateTab && (
                  <>
                    {activeRole === 'provider' ? (
                      <FestivaButton variant="dark" size="sm" onClick={() => onNavigateTab('provider')}>
                        <Briefcase className="h-3.5 w-3.5 text-[#E50078]" />
                        Mi portal de proveedor
                      </FestivaButton>
                    ) : (
                      <>
                        <FestivaButton variant="dark" size="sm" onClick={() => onNavigateTab('ai')}>
                          <Sparkles className="h-3.5 w-3.5 text-[#E50078]" />
                          Tu asistente FESTIVA
                        </FestivaButton>
                        <FestivaButton variant="ghost" size="sm" onClick={() => onNavigateTab('quotes')}>
                          <FileText className="h-3.5 w-3.5" />
                          Ver cotizaciones
                        </FestivaButton>
                      </>
                    )}
                    <FestivaButton variant="ghost" size="sm" onClick={() => onNavigateTab('contracts')}>
                      <FileCheck2 className="h-3.5 w-3.5 text-[#E50078]" />
                      Contratos PDF
                    </FestivaButton>
                    {isAdminServerVerified && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('admin')}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E50078] bg-white px-4 py-1.5 text-xs font-semibold text-[#E50078]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Panel de administración
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </FestivaCard>

      {/* Black Highlight Card matching Page 6 */}
      <FestivaHighlightSection
        title="¿Ofreces servicios?"
        subtitle={
          activeRole === 'client'
            ? 'Cambia a modo proveedor y recibe clientes'
            : 'Administra tu perfil comercial, paquetes y solicitudes'
        }
      >
        <FestivaButton
          variant="primary"
          size="lg"
          disabled={switchingProvider}
          onClick={handleSwitchToProvider}
          className="w-full"
        >
          {switchingProvider
            ? 'Abriendo...'
            : activeRole === 'client'
              ? 'Cambiar a proveedor'
              : 'Ir a mi portal de proveedor'}
        </FestivaButton>
      </FestivaHighlightSection>

      {/* Centered Magenta Cerrar sesión link matching Page 6 */}
      <div className="pt-1 pb-4 text-center">
        <button
          type="button"
          onClick={logout}
          className="inline-flex min-h-[44px] items-center justify-center px-6 text-sm font-bold text-[#E50078] hover:underline"
        >
          Cerrar sesión
        </button>
      </div>
    </div>
  );
};
