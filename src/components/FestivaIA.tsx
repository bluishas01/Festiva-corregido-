import React, { useMemo, useState } from 'react';
import { doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { Sparkles, Send, CheckCircle2, ListPlus, Wand2, AlertCircle } from 'lucide-react';
import { db, getAuthHeaders, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import {
  formatMXN,
  getCategoryName,
  type FestivaEvent,
  type ProviderProfile,
} from '../types/festiva';
import {
  FestivaButton,
  FestivaCard,
  FestivaSectionHeader,
  festivaInputClass,
  festivaSelectClass,
} from './FestivaUI';

interface FestivaIAProps {
  events: FestivaEvent[];
  providers: ProviderProfile[];
  selectedEventId: string | null;
}

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

interface StructuredPlan {
  summary: string;
  decorConcept: string;
  invitationCopy: string;
  cateringEstimate: {
    mainCoursePortions: number;
    drinksLiters: number;
    iceKg: number;
    cakeServings: number;
    notes: string;
  };
  budgetBreakdown: Array<{
    category: string;
    suggestedAmount: number;
    economyTip: string;
  }>;
  tasks: Array<{
    title: string;
    phase: string;
    timeSlot?: string;
    priority: string;
  }>;
}

const QUICK_PROMPTS = [
  'Distribuye mi presupuesto en MXN por rubros prioritarios',
  'Calcula cantidades exactas de comida, bebidas y hielo para mis invitados',
  'Sugiere un cronograma hora por hora para el día del evento',
  'Dame alternativas económicas sin perder elegancia',
  'Propón un concepto de decoración y paleta de colores',
  'Redacta un texto emotivo para la invitación de WhatsApp',
];

export const FestivaIA: React.FC<FestivaIAProps> = ({ events, providers, selectedEventId }) => {
  const { user } = useAuth();
  const [contextEventId, setContextEventId] = useState<string>(selectedEventId || events[0]?.id || '');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'model',
      text: '¡Hola! Soy tu asistente FESTIVA. Te ayudo a repartir tu presupuesto en MXN, calcular cuánta comida y bebida necesitas, armar horarios, pensar en decoración o sugerirte proveedores reales. ¿Qué estamos planeando?',
    },
  ]);
  const [input, setInput] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [plan, setPlan] = useState<StructuredPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);

  const activeEvent = useMemo(
    () => events.find((e) => e.id === contextEventId) || events[0] || null,
    [events, contextEventId]
  );

  const realProvidersSummary = useMemo(
    () =>
      providers
        .filter((p) => p.approvalStatus === 'approved' && !p.isDemo)
        .map((p) => ({
          nombre: p.businessName,
          categoria: getCategoryName(p.categoryId),
          ciudad: `${p.city}, ${p.state}`,
          precioDesdeMXN: p.priceFrom,
          servicios: p.services?.slice(0, 5) || [],
        })),
    [providers]
  );

  async function sendChatMessage(textToSend: string) {
    if (!textToSend.trim() || loadingChat) return;
    setError(null);
    const nextMessages: ChatMessage[] = [...messages, { role: 'user', text: textToSend.trim() }];
    setMessages(nextMessages);
    setInput('');
    setLoadingChat(true);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: textToSend.trim(),
          history: messages.slice(-6),
          eventContext: activeEvent
            ? {
                nombre: activeEvent.name,
                categoria: activeEvent.category,
                fecha: activeEvent.date,
                hora: activeEvent.time,
                ubicacion: activeEvent.location,
                ciudad: activeEvent.city,
                invitadosEstimados: activeEvent.estimatedGuests,
                presupuestoMXN: activeEvent.budget,
                descripcion: activeEvent.description,
              }
            : null,
          providersContext: realProvidersSummary,
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'No pudimos hablar con tu asistente FESTIVA en este momento.');
      } else {
        setMessages((prev) => [...prev, { role: 'model', text: data.reply || '' }]);
      }
    } catch {
      setError('Revisa tu internet e intenta escribir de nuevo.');
    } finally {
      setLoadingChat(false);
    }
  }

  async function handleGeneratePlan() {
    if (!activeEvent || loadingPlan) return;
    setError(null);
    setAppliedMsg(null);
    setLoadingPlan(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/plan', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          eventContext: {
            nombre: activeEvent.name,
            categoria: activeEvent.category,
            fecha: activeEvent.date,
            hora: activeEvent.time,
            ubicacion: activeEvent.location,
            ciudad: activeEvent.city,
            invitadosEstimados: activeEvent.estimatedGuests,
            presupuestoMXN: activeEvent.budget,
          },
          providersContext: realProvidersSummary,
        }),
      });
      const data = (await res.json()) as { plan?: StructuredPlan; error?: string };
      if (!res.ok || !data.plan) {
        setError(data.error || 'No pudimos armar el plan completo. Intenta de nuevo.');
      } else {
        setPlan(data.plan);
      }
    } catch {
      setError('Hubo un problema de conexión al armar tu plan.');
    } finally {
      setLoadingPlan(false);
    }
  }

  async function handleApplyTasksToEvent() {
    if (!user || !activeEvent || !plan) return;
    setAppliedMsg(null);
    try {
      for (let i = 0; i < Math.min(plan.tasks.length, 10); i++) {
        const t = plan.tasks[i];
        const taskId = `ai_task_${Date.now()}_${i}`;
        await setDoc(doc(db, 'events', activeEvent.id, 'tasks', taskId), {
          ownerId: user.uid,
          eventId: activeEvent.id,
          title: t.title.slice(0, 160),
          dueDate: '',
          timeSlot: (t.timeSlot || '').slice(0, 20),
          phase: t.phase === 'timeline' ? 'timeline' : 'checklist',
          priority: t.priority === 'alta' || t.priority === 'baja' ? t.priority : 'media',
          completed: false,
          notes: 'Sugerido por tu asistente FESTIVA',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setAppliedMsg(`¡Listo! Agregamos ${Math.min(plan.tasks.length, 10)} pendientes a ${activeEvent.name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${activeEvent.id}/tasks`);
    }
  }

  async function handleApplyInviteCopy() {
    if (!user || !activeEvent || !plan) return;
    try {
      await updateDoc(doc(db, 'events', activeEvent.id), {
        inviteMessage: plan.invitationCopy.slice(0, 600),
        updatedAt: serverTimestamp(),
      });
      setAppliedMsg(`¡Listo! Guardamos el texto en la invitación de ${activeEvent.name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${activeEvent.id}`);
    }
  }

  return (
    <div className="space-y-6">
      <FestivaSectionHeader
        kicker="Ayuda inteligente para tu fiesta"
        title="Tu asistente FESTIVA"
        subtitle="Calcula comida, bebidas, tiempos y presupuesto en MXN según tu evento."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            {events.length > 0 && (
              <select
                value={activeEvent?.id || ''}
                onChange={(e) => setContextEventId(e.target.value)}
                className={`${festivaSelectClass} w-auto text-xs font-semibold`}
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    Plan: {ev.name}
                  </option>
                ))}
              </select>
            )}
            <FestivaButton
              variant="primary"
              disabled={!activeEvent || loadingPlan}
              onClick={handleGeneratePlan}
            >
              <Wand2 className="h-4 w-4" />
              {loadingPlan ? 'Armando tu plan...' : 'Armar plan completo'}
            </FestivaButton>
          </div>
        }
      />

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {appliedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>{appliedMsg}</span>
        </div>
      )}

      {/* Structured Plan Output */}
      {plan && (
        <FestivaCard padding="lg" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9DADF] pb-4">
            <div>
              <h2 className="font-display text-xl font-extrabold text-[#0B0B0D]">Ideas para {activeEvent?.name}</h2>
              <p className="mt-1 text-xs text-[#777982]">{plan.summary}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <FestivaButton variant="dark" size="sm" onClick={handleApplyTasksToEvent}>
                <ListPlus className="h-3.5 w-3.5" />
                Pasar tareas a mi plan
              </FestivaButton>
              <FestivaButton variant="secondary" size="sm" onClick={handleApplyInviteCopy}>
                Usar en mi invitación
              </FestivaButton>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-xl border border-[#D9DADF] bg-[#F2F3F6] p-4 space-y-2 text-xs">
              <h3 className="font-bold text-[#0B0B0D]">Cálculo de alimentos y bebidas</h3>
              <p className="tabular-nums text-[#0B0B0D]">Platillos principales: <strong>{plan.cateringEstimate.mainCoursePortions}</strong></p>
              <p className="tabular-nums text-[#0B0B0D]">Bebidas totales: <strong>{plan.cateringEstimate.drinksLiters} litros</strong></p>
              <p className="tabular-nums text-[#0B0B0D]">Hielo estimado: <strong>{plan.cateringEstimate.iceKg} kg</strong></p>
              <p className="tabular-nums text-[#0B0B0D]">Porciones de pastel: <strong>{plan.cateringEstimate.cakeServings}</strong></p>
              <p className="text-[#777982] pt-1">{plan.cateringEstimate.notes}</p>
            </div>

            <div className="rounded-xl border border-[#D9DADF] bg-[#F2F3F6] p-4 space-y-2 text-xs">
              <h3 className="font-bold text-[#0B0B0D]">Concepto decorativo e invitación</h3>
              <p className="text-[#777982]">{plan.decorConcept}</p>
              <p className="pt-2 italic text-[#0B0B0D]">"{plan.invitationCopy}"</p>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-[#0B0B0D]">Distribución sugerida de presupuesto</h3>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {plan.budgetBreakdown.map((b, idx) => (
                <div key={idx} className="rounded-xl border border-[#D9DADF] bg-white p-3.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-[#0B0B0D]">
                    <span>{b.category}</span>
                    <span className="font-mono text-[#E50078] tabular-nums">{formatMXN(b.suggestedAmount)}</span>
                  </div>
                  <p className="mt-1 text-[#777982]">Tip ahorro: {b.economyTip}</p>
                </div>
              ))}
            </div>
          </div>
        </FestivaCard>
      )}

      {/* Conversational Assistant */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-4 space-y-3">
          <FestivaCard className="space-y-3">
            <h2 className="text-sm font-bold text-[#0B0B0D] flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#FDF0F6] text-[#E50078]">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              Consultas rápidas
            </h2>
            <div className="space-y-2">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendChatMessage(q)}
                  className="w-full text-left rounded-xl border border-[#D9DADF] bg-[#F2F3F6]/70 px-3.5 py-2.5 text-xs font-medium text-[#0B0B0D] hover:border-[#E50078]/50 hover:bg-[#FDF0F6] transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
            <p className="pt-1 text-[11px] text-[#777982]">
              Proveedores reales disponibles para recomendarte: {realProvidersSummary.length}.
            </p>
          </FestivaCard>
        </aside>

        <FestivaCard padding="none" className="lg:col-span-8 flex flex-col h-[540px]">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#0B0B0D] text-white'
                      : 'border border-[#D9DADF] bg-[#F2F3F6] text-[#0B0B0D]'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {loadingChat && (
              <div className="text-xs font-medium text-[#777982]">Tu asistente FESTIVA está pensando...</div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendChatMessage(input);
            }}
            className="border-t border-[#D9DADF] p-3 flex items-center gap-2"
          >
            <input
              type="text"
              maxLength={2000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pregunta sobre menú, bebidas, dinero, horarios o ideas..."
              className={`${festivaInputClass} flex-1`}
            />
            <FestivaButton
              type="submit"
              variant="primary"
              disabled={loadingChat || !input.trim()}
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Enviar</span>
            </FestivaButton>
          </form>
        </FestivaCard>
      </div>
    </div>
  );
};
