import React, { useEffect, useState } from 'react';
import { ChevronLeft, Mail, Lock, User, MapPin, CheckCircle2, AlertCircle, Tag } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_MARKETPLACE_CATEGORIES, type AccountType } from '../types/festiva';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register' | 'reset';
  initialAccountType?: AccountType;
}

const PENDING_PROVIDER_CATEGORY_KEY = 'festiva_pending_provider_category';

function translateAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('auth/operation-not-allowed')) {
    return 'El acceso con correo aún no está activado. Puedes entrar rápido con Google.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
    return 'Tu correo o contraseña no coinciden. Revísalos o recupera tu contraseña.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'Ese correo ya tiene una cuenta. Intenta iniciar sesión.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Usa una contraseña de al menos 6 caracteres.';
  }
  if (msg.includes('auth/invalid-email')) {
    return 'Escribe un correo electrónico válido.';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Cerraste la ventana de Google antes de terminar.';
  }
  if (msg.includes('auth/too-many-requests')) {
    return 'Hiciste varios intentos seguidos. Espera un momento y vuelve a probar.';
  }
  return 'No pudimos completar el acceso. Revisa tu conexión e intenta de nuevo.';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  initialMode = 'login',
  initialAccountType = 'client',
}) => {
  const { signInWithGoogle, signInWithEmail, registerWithEmail, sendPasswordReset } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Acámbaro');
  const [accountType, setAccountType] = useState<AccountType>(initialAccountType);
  const [providerCategory, setProviderCategory] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setAccountType(initialAccountType);
      setProviderCategory('');
      setError(null);
      setNotice(null);
    }
  }, [isOpen, initialMode, initialAccountType]);

  if (!isOpen) return null;

  const isValidEmail = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());

  const persistPendingProviderCategory = () => {
    if (accountType === 'provider' && providerCategory) {
      sessionStorage.setItem(PENDING_PROVIDER_CATEGORY_KEY, providerCategory);
      localStorage.setItem(PENDING_PROVIDER_CATEGORY_KEY, providerCategory);
    } else {
      sessionStorage.removeItem(PENDING_PROVIDER_CATEGORY_KEY);
      localStorage.removeItem(PENDING_PROVIDER_CATEGORY_KEY);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);

    if (mode === 'register') {
      if (city.trim().length < 2) {
        setError('Escribe tu ciudad (mínimo 2 caracteres) antes de continuar.');
        return;
      }
      if (
        accountType === 'provider' &&
        (!providerCategory || !DEFAULT_MARKETPLACE_CATEGORIES.some((c) => c.slug === providerCategory))
      ) {
        setError('Selecciona la categoría principal de tu negocio para registrarte como proveedor.');
        return;
      }
      persistPendingProviderCategory();
    }

    setBusy(true);
    try {
      await signInWithGoogle(
        mode === 'register'
          ? { accountType, city: city.trim() || 'Acámbaro' }
          : undefined
      );
      onClose();
    } catch (err) {
      setError(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!isValidEmail(email)) {
      setError('Escribe un correo electrónico válido.');
      return;
    }

    if (mode === 'register') {
      if (displayName.trim().length < 2) {
        setError('Escribe tu nombre completo (mínimo 2 caracteres).');
        return;
      }
      if (city.trim().length < 2) {
        setError('Escribe tu ciudad (mínimo 2 caracteres).');
        return;
      }
      if (
        accountType === 'provider' &&
        (!providerCategory || !DEFAULT_MARKETPLACE_CATEGORIES.some((c) => c.slug === providerCategory))
      ) {
        setError('Selecciona la categoría principal de tu negocio antes de crear tu cuenta.');
        return;
      }
      if (password.length < 6) {
        setError('Usa una contraseña de al menos 6 caracteres.');
        return;
      }
      persistPendingProviderCategory();
    } else if (mode === 'login' && password.length < 6) {
      setError('Ingresa tu contraseña (mínimo 6 caracteres).');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
        onClose();
      } else if (mode === 'register') {
        await registerWithEmail({
          displayName: displayName.trim(),
          email: email.trim(),
          password,
          accountType,
          city: city.trim(),
        });
        setNotice('¡Listo! Revisa tu correo para confirmar tu cuenta y empezar.');
      } else {
        await sendPasswordReset(email);
        setNotice('Te mandamos un enlace a tu correo para cambiar tu contraseña.');
      }
    } catch (err) {
      setError(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B0D]/55 p-3 sm:p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-md rounded-3xl border border-[#D9DADF] bg-[#F2F3F6] p-6 sm:p-7 shadow-2xl max-h-[94vh] overflow-y-auto">
        <button
          type="button"
          onClick={() => {
            if (mode === 'reset') {
              setMode('login');
              setError(null);
              setNotice(null);
            } else {
              onClose();
            }
          }}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#D9DADF] bg-white text-[#0B0B0D] shadow-xs hover:bg-[#E8E9EE] transition-colors"
          aria-label={mode === 'reset' ? 'Volver a iniciar sesión' : 'Cerrar'}
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <h2 className="mt-5 font-display text-3xl font-extrabold text-[#0B0B0D] tracking-tight">
          {mode === 'login' && 'Inicia sesión'}
          {mode === 'register' && 'Crea tu cuenta'}
          {mode === 'reset' && 'Recupera tu contraseña'}
        </h2>
        <p className="mt-1.5 text-sm text-[#777982]">
          {mode === 'login' && 'Entra para ver tus fiestas, invitados y cotizaciones'}
          {mode === 'register' && 'Elige cómo quieres usar Festiva'}
          {mode === 'reset' && 'Escribe tu correo y te enviamos un enlace para cambiarla'}
        </p>

        {mode === 'register' && (
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setAccountType('client');
                setError(null);
              }}
              className={`rounded-2xl bg-white p-4 text-left transition-all ${
                accountType === 'client' || accountType === 'both'
                  ? 'border-2 border-[#E50078] shadow-xs'
                  : 'border border-[#D9DADF] hover:border-[#777982]'
              }`}
            >
              <p className="text-sm font-bold text-[#0B0B0D]">Quiero organizar</p>
              <p className="mt-1 text-xs leading-snug text-[#777982]">
                Encuentra y reserva todo para tu fiesta
              </p>
            </button>
            <button
              type="button"
              onClick={() => {
                setAccountType('provider');
                setError(null);
              }}
              className={`rounded-2xl bg-white p-4 text-left transition-all ${
                accountType === 'provider'
                  ? 'border-2 border-[#E50078] shadow-xs'
                  : 'border border-[#D9DADF] hover:border-[#777982]'
              }`}
            >
              <p className="text-sm font-bold text-[#0B0B0D]">Soy proveedor</p>
              <p className="mt-1 text-xs leading-snug text-[#777982]">
                Ofrece tus servicios y recibe clientes
              </p>
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-3.5">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-bold text-[#0B0B0D] mb-1.5">
                  {accountType === 'provider' ? 'Tu nombre o responsable *' : 'Nombre *'}
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3.5 h-4 w-4 text-[#777982]" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Tu nombre completo"
                    className="w-full min-h-[48px] rounded-2xl border border-[#D9DADF] bg-white pl-10 pr-3.5 text-sm text-[#0B0B0D] placeholder:text-[#777982] focus:border-[#E50078] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B0B0D] mb-1.5">Ciudad *</label>
                <div className="relative">
                  <MapPin className="absolute left-3.5 top-3.5 h-4 w-4 text-[#777982]" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Acámbaro"
                    className="w-full min-h-[48px] rounded-2xl border border-[#D9DADF] bg-white pl-10 pr-3.5 text-sm text-[#0B0B0D] placeholder:text-[#777982] focus:border-[#E50078] focus:outline-none"
                  />
                </div>
              </div>

              {accountType === 'provider' && (
                <div>
                  <label className="block text-xs font-bold text-[#0B0B0D] mb-1.5">
                    Categoría de tu negocio *
                  </label>
                  <div className="relative">
                    <Tag className="absolute left-3.5 top-3.5 h-4 w-4 text-[#777982] pointer-events-none" />
                    <select
                      required
                      value={providerCategory}
                      onChange={(e) => setProviderCategory(e.target.value)}
                      className="w-full min-h-[48px] rounded-2xl border border-[#D9DADF] bg-white pl-10 pr-3.5 text-sm text-[#0B0B0D] focus:border-[#E50078] focus:outline-none"
                    >
                      <option value="">Selecciona una categoría</option>
                      {DEFAULT_MARKETPLACE_CATEGORIES.filter((c) => c.active).map((cat) => (
                        <option key={cat.slug} value={cat.slug}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </>
          )}

          <div>
            <label className="block text-xs font-bold text-[#0B0B0D] mb-1.5">Correo *</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-3.5 h-4 w-4 text-[#777982]" />
              <input
                type="email"
                required
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com"
                className="w-full min-h-[48px] rounded-2xl border border-[#D9DADF] bg-white pl-10 pr-3.5 text-sm text-[#0B0B0D] placeholder:text-[#777982] focus:border-[#E50078] focus:outline-none"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-[#0B0B0D]">Contraseña *</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError(null);
                      setNotice(null);
                    }}
                    className="text-xs font-semibold text-[#E50078] hover:underline"
                  >
                    ¿La olvidaste?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-[#777982]" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full min-h-[48px] rounded-2xl border border-[#D9DADF] bg-white pl-10 pr-3.5 text-sm text-[#0B0B0D] placeholder:text-[#777982] focus:border-[#E50078] focus:outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-2 w-full min-h-[50px] rounded-2xl bg-[#E50078] px-5 py-3 text-sm font-bold text-white hover:bg-[#C40066] transition-colors disabled:opacity-60"
          >
            <span>
              {busy
                ? 'Un momento...'
                : mode === 'login'
                  ? 'Iniciar sesión'
                  : mode === 'register'
                    ? 'Crear cuenta'
                    : 'Enviar enlace'}
            </span>
          </button>
        </form>

        {mode !== 'reset' && (
          <div className="mt-4">
            <div className="my-3 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#D9DADF]" />
              <span className="text-xs text-[#777982]">o</span>
              <div className="h-px flex-1 bg-[#D9DADF]" />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-2xl border border-[#D9DADF] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B0B0D] hover:bg-[#E8E9EE] transition-colors disabled:opacity-60"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
              </svg>
              Continuar con Google
            </button>
          </div>
        )}

        {mode !== 'reset' && (
          <p className="mt-5 text-center text-xs text-[#777982]">
            <span>{mode === 'login' ? '¿Aún no tienes cuenta?' : '¿Ya tienes cuenta?'}</span>{' '}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError(null);
                setNotice(null);
              }}
              className="font-bold text-[#E50078] hover:underline"
            >
              <span>{mode === 'login' ? 'Crear cuenta' : 'Inicia sesión'}</span>
            </button>
          </p>
        )}
      </div>
    </div>
  );
};
