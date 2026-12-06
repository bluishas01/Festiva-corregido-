import React, { useEffect, useState } from 'react';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import { CalendarDays, Clock, MapPin, CheckCircle2, Share2, ArrowLeft } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatDateEs, type DigitalInvitation } from '../types/festiva';
import { LoadingSkeleton } from './UIStates';

interface PublicInvitationPageProps {
  inviteId: string;
  onExitPublicView: () => void;
}

const THEME_STYLES: Record<DigitalInvitation['inviteTheme'], { bg: string; card: string; accent: string; btn: string; text: string; muted: string }> = {
  editorial: {
    bg: 'bg-[#F2F3F6]',
    card: 'bg-white border-[#D9DADF]',
    accent: 'text-[#E50078]',
    btn: 'bg-[#E50078] hover:bg-[#C40066]',
    text: 'text-[#0B0B0D]',
    muted: 'text-[#777982]',
  },
  jardin: {
    bg: 'bg-[#F2F6F3]',
    card: 'bg-white border-[#D6E2DA]',
    accent: 'text-[#2D5A3C]',
    btn: 'bg-[#2D5A3C] hover:bg-[#22452E]',
    text: 'text-[#142218]',
    muted: 'text-[#4E6154]',
  },
  nocturno: {
    bg: 'bg-[#0B0B0D]',
    card: 'bg-[#141418] border-[#27272F]',
    accent: 'text-[#E50078]',
    btn: 'bg-[#E50078] hover:bg-[#C40066]',
    text: 'text-white',
    muted: 'text-[#B8BAC4]',
  },
  clasico: {
    bg: 'bg-[#FAF6F0]',
    card: 'bg-white border-[#E6DAC8]',
    accent: 'text-[#8C5A2B]',
    btn: 'bg-[#8C5A2B] hover:bg-[#704721]',
    text: 'text-[#221A12]',
    muted: 'text-[#6B5A48]',
  },
};

export const PublicInvitationPage: React.FC<PublicInvitationPageProps> = ({ inviteId, onExitPublicView }) => {
  const [invitation, setInvitation] = useState<DigitalInvitation | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [guestName, setGuestName] = useState('');
  const [phone, setPhone] = useState('');
  const [attending, setAttending] = useState(true);
  const [companions, setCompanions] = useState(0);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      const path = `invitations/${inviteId}`;
      try {
        const snap = await getDoc(doc(db, 'invitations', inviteId));
        if (!active) return;
        if (!snap.exists()) {
          setNotFound(true);
        } else {
          setInvitation({ id: snap.id, ...(snap.data() as Omit<DigitalInvitation, 'id'>) });
        }
      } catch (err) {
        if (active) setNotFound(true);
        handleFirestoreError(err, OperationType.GET, path);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [inviteId]);

  const handleRsvpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invitation) return;
    setSubmitting(true);
    setSubmitError(null);
    const rsvpId = `rsvp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const path = `invitations/${invitation.id}/rsvps/${rsvpId}`;
    try {
      await setDoc(doc(db, 'invitations', invitation.id, 'rsvps', rsvpId), {
        invitationId: invitation.id,
        ownerId: invitation.ownerId,
        guestName: guestName.trim().slice(0, 120),
        phone: phone.trim().slice(0, 30),
        attending,
        companions: attending ? Math.max(0, Math.min(20, Number(companions) || 0)) : 0,
        message: message.trim().slice(0, 300),
        createdAt: serverTimestamp(),
      });
      setSubmitted(true);
    } catch (err) {
      setSubmitError('No pudimos guardar tu respuesta. Revisa tu conexión e intenta otra vez.');
      console.error(path, err);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F2F3F6] px-4 py-10">
        <div className="mx-auto max-w-xl">
          <LoadingSkeleton variant="page" label="Abriendo tu invitación..." />
        </div>
      </div>
    );
  }

  if (notFound || !invitation) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F2F3F6] p-6">
        <div className="max-w-md rounded-3xl border border-[#D9DADF] bg-white p-8 text-center shadow-xs">
          <h1 className="font-display text-2xl font-extrabold text-[#0B0B0D]">Invitación no disponible</h1>
          <p className="mt-2 text-sm text-[#777982]">
            Este enlace ya no existe o fue retirado por quien organiza el evento.
          </p>
          <button
            type="button"
            onClick={onExitPublicView}
            className="mt-6 inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#E50078] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#C40066] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Ir a FESTIVA
          </button>
        </div>
      </div>
    );
  }

  const theme = THEME_STYLES[invitation.inviteTheme] || THEME_STYLES.editorial;
  const shareUrl = `${window.location.origin}/?invitacion=${encodeURIComponent(invitation.id)}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `¡Estás invitado a ${invitation.eventName}! Fecha: ${formatDateEs(invitation.date)}. Confirma aquí: ${shareUrl}`
  )}`;

  return (
    <div className={`min-h-screen ${theme.bg} px-4 py-8 sm:py-12`}>
      <div className="mx-auto max-w-xl space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onExitPublicView}
            className={`inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium ${theme.muted} hover:underline`}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Hecho con FESTIVA
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold ${theme.accent} hover:underline`}
          >
            <Share2 className="h-3.5 w-3.5" />
            Mandar por WhatsApp
          </a>
        </div>

        <article className={`rounded-3xl border ${theme.card} p-6 sm:p-10 shadow-sm`}>
          <p className={`text-xs font-semibold ${theme.accent}`}>
            {invitation.category || 'Celebración especial'}
          </p>
          <h1 className={`mt-2 font-display text-3xl sm:text-4xl font-bold ${theme.text}`}>
            {invitation.eventName}
          </h1>
          {invitation.hostName && (
            <p className={`mt-2 text-sm ${theme.muted}`}>Te invita: {invitation.hostName}</p>
          )}

          {invitation.inviteMessage && (
            <p className={`mt-5 text-sm leading-relaxed ${theme.muted}`}>{invitation.inviteMessage}</p>
          )}

          <div className={`mt-7 space-y-3 border-t border-b py-5 ${theme.muted} border-current/15 text-sm`}>
            <div className="flex items-center gap-3">
              <CalendarDays className={`h-4 w-4 shrink-0 ${theme.accent}`} />
              <span className={theme.text}>{formatDateEs(invitation.date)}</span>
            </div>
            {invitation.time && (
              <div className="flex items-center gap-3">
                <Clock className={`h-4 w-4 shrink-0 ${theme.accent}`} />
                <span className={theme.text}>{invitation.time} hrs</span>
              </div>
            )}
            <div className="flex items-start gap-3">
              <MapPin className={`h-4 w-4 shrink-0 mt-0.5 ${theme.accent}`} />
              <span className={theme.text}>{invitation.location}</span>
            </div>
          </div>

          <div className="mt-6 flex flex-col items-center justify-center gap-2 rounded-2xl bg-white p-4 text-center border border-[#D9DADF]">
            <QRCodeSVG value={shareUrl} size={132} bgColor="#FFFFFF" fgColor="#0B0B0D" />
            <p className="text-[11px] text-[#777982]">Escanea para abrir esta invitación</p>
          </div>

          {invitation.rsvpEnabled && (
            <div className="mt-8 pt-6 border-t border-current/15">
              <h2 className={`font-display text-xl font-bold ${theme.text}`}>
                ¿Nos acompañas?
              </h2>

              {submitted ? (
                <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 flex items-start gap-2.5">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">¡Listo! Guardamos tu respuesta.</p>
                    <p className="mt-0.5 text-xs">Gracias por avisar para {invitation.eventName}.</p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleRsvpSubmit} className="mt-4 space-y-3.5">
                  {submitError && (
                    <p className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800">{submitError}</p>
                  )}
                  <div>
                    <label className={`block text-xs font-medium mb-1.5 ${theme.text}`}>Tu nombre</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Nombre y apellido"
                      className="w-full min-h-[44px] rounded-xl border border-[#D9DADF] bg-white px-3.5 text-sm text-[#0B0B0D] focus:border-[#E50078] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={`block text-xs font-medium mb-1.5 ${theme.text}`}>WhatsApp (opcional)</label>
                      <input
                        type="tel"
                        maxLength={30}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Tu número"
                        className="w-full min-h-[44px] rounded-xl border border-[#D9DADF] bg-white px-3.5 text-sm text-[#0B0B0D] focus:border-[#E50078] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className={`block text-xs font-medium mb-1.5 ${theme.text}`}>¿Vas a asistir?</label>
                      <select
                        value={attending ? 'yes' : 'no'}
                        onChange={(e) => setAttending(e.target.value === 'yes')}
                        className="w-full min-h-[44px] rounded-xl border border-[#D9DADF] bg-white px-3.5 text-sm text-[#0B0B0D] focus:border-[#E50078] focus:outline-none"
                      >
                        <option value="yes">¡Sí, ahí nos vemos!</option>
                        <option value="no">No podré ir</option>
                      </select>
                    </div>
                  </div>
                  {attending && (
                    <div>
                      <label className={`block text-xs font-medium mb-1.5 ${theme.text}`}>
                        ¿Cuántas personas van contigo? (sin contarte a ti)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={companions}
                        onChange={(e) => setCompanions(Number(e.target.value))}
                        className="w-full min-h-[44px] rounded-xl border border-[#D9DADF] bg-white px-3.5 text-sm text-[#0B0B0D] tabular-nums focus:border-[#E50078] focus:outline-none"
                      />
                    </div>
                  )}
                  <div>
                    <label className={`block text-xs font-medium mb-1.5 ${theme.text}`}>Mensaje (opcional)</label>
                    <textarea
                      rows={2}
                      maxLength={300}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Un saludo o si tienes alguna alergia..."
                      className="w-full rounded-xl border border-[#D9DADF] bg-white p-3.5 text-sm text-[#0B0B0D] focus:border-[#E50078] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`w-full min-h-[48px] rounded-xl ${theme.btn} px-5 py-3 text-sm font-semibold text-white transition-colors disabled:opacity-60`}
                  >
                    {submitting ? 'Enviando...' : 'Confirmar asistencia'}
                  </button>
                </form>
              )}
            </div>
          )}
        </article>
      </div>
    </div>
  );
};
