import React, { useMemo, useState } from 'react';
import { doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, XCircle, Briefcase, FileText, ArrowRightLeft, FileCheck2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { CONTRACT_STATUS_LABELS } from '../lib/contractEngine';
import { generateContractFromQuote } from '../lib/contractService';
import {
  FestivaButton,
  FestivaCard,
  FestivaSectionHeader,
  FestivaStatusBadge,
  type StatusTone,
} from './FestivaUI';
import {
  formatDateEs,
  formatMXN,
  type ContractRecord,
  type FestivaEvent,
  type ProviderProfile,
  type Quote,
  type QuoteStatus,
} from '../types/festiva';

interface QuotesHubProps {
  quotes: Quote[];
  contracts?: ContractRecord[];
  events?: FestivaEvent[];
  providers?: ProviderProfile[];
  onNavigateMarketplace: () => void;
  onOpenContracts?: (contractId?: string) => void;
}

const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  requested: 'Solicitud enviada',
  quoted: 'Propuesta recibida',
  accepted: 'Aceptada',
  hired: 'Contratada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
};

const QUOTE_STATUS_TONE: Record<QuoteStatus, StatusTone> = {
  requested: 'warning',
  quoted: 'magenta',
  accepted: 'magenta',
  hired: 'success',
  rejected: 'neutral',
  cancelled: 'danger',
};

export const QuotesHub: React.FC<QuotesHubProps> = ({
  quotes,
  contracts = [],
  events = [],
  providers = [],
  onNavigateMarketplace,
  onOpenContracts,
}) => {
  const { user, profile } = useAuth();
  const [filter, setFilter] = useState<'all' | 'active' | 'hired' | 'history'>('all');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [generatingContractForId, setGeneratingContractForId] = useState<string | null>(null);

  const clientQuotes = useMemo(
    () => quotes.filter((q) => user && q.clientId === user.uid),
    [quotes, user]
  );

  const filteredQuotes = useMemo(() => {
    return clientQuotes.filter((q) => {
      if (filter === 'active') return q.status === 'requested' || q.status === 'quoted' || q.status === 'accepted';
      if (filter === 'hired') return q.status === 'hired';
      if (filter === 'history') return q.status === 'rejected' || q.status === 'cancelled';
      return true;
    });
  }, [clientQuotes, filter]);

  const comparedQuotes = clientQuotes.filter((q) => compareIds.includes(q.id));

  function toggleCompare(id: string) {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  }

  async function handleUpdateQuoteStatus(q: Quote, nextStatus: QuoteStatus) {
    if (!user) return;
    setActionNotice(null);
    try {
      await updateDoc(doc(db, 'quotes', q.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      if (nextStatus === 'hired' && typeof q.proposedAmount === 'number') {
        const expId = `exp_qt_${q.id}`;
        await setDoc(doc(db, 'events', q.eventId, 'expenses', expId), {
          ownerId: user.uid,
          eventId: q.eventId,
          concept: `${q.serviceCategory || 'Servicio'} — ${q.providerName}`.slice(0, 140),
          category: (q.serviceCategory || 'Proveedor').slice(0, 80),
          providerName: q.providerName.slice(0, 120),
          totalAmount: q.proposedAmount,
          paidAmount: 0,
          status: 'pending',
          dueDate: q.eventDate || '',
          paymentMethod: 'bank_transfer',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        try {
          const matchedEvent = events.find((ev) => ev.id === q.eventId) || null;
          const matchedProvider = providers.find((p) => p.id === q.providerId) || null;
          const contractRes = await generateContractFromQuote({
            quote: { ...q, status: 'hired' },
            actorUid: user.uid,
            actorName: profile?.displayName || user.displayName || q.clientName,
            actorRole: 'client',
            clientProfile: profile,
            clientEmailFallback: user.email || '',
            eventRecord: matchedEvent,
            providerRecord: matchedProvider,
            initialStatus: 'pending_provider',
          });
          setActionNotice(
            `¡Listo! Contrataste a ${q.providerName}, sumamos el gasto a ${q.eventName} y se generó el contrato ${contractRes.folio} (pendiente de aceptación electrónica).`
          );
        } catch {
          setActionNotice(
            `Contrataste a ${q.providerName} y sumamos el gasto a ${q.eventName}. Puedes generar o revisar el contrato digital desde la pestaña Contratos.`
          );
        }
      } else {
        setActionNotice(`Estado actualizado: ${QUOTE_STATUS_LABEL[nextStatus]}.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `quotes/${q.id}`);
    }
  }

  async function handleGenerateMissingContract(q: Quote) {
    if (!user) return;
    setGeneratingContractForId(q.id);
    setActionNotice(null);
    try {
      const matchedEvent = events.find((ev) => ev.id === q.eventId) || null;
      const matchedProvider = providers.find((p) => p.id === q.providerId) || null;
      const res = await generateContractFromQuote({
        quote: q,
        actorUid: user.uid,
        actorName: profile?.displayName || user.displayName || q.clientName,
        actorRole: 'client',
        clientProfile: profile,
        clientEmailFallback: user.email || '',
        eventRecord: matchedEvent,
        providerRecord: matchedProvider,
        initialStatus: 'pending_provider',
      });
      setActionNotice(`Contrato digital ${res.folio} generado correctamente.`);
      onOpenContracts?.(res.contractId);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'No pudimos generar el contrato en este momento.');
    } finally {
      setGeneratingContractForId(null);
    }
  }

  return (
    <div className="space-y-6">
      <FestivaSectionHeader
        kicker="Precios y contrataciones"
        title="Compara tus opciones"
        subtitle="Revisa los precios que te enviaron, compáralos en MXN y elige el mejor para tu fiesta."
        action={
          <FestivaButton variant="primary" size="md" onClick={onNavigateMarketplace}>
            Pedir otro precio
          </FestivaButton>
        }
      />

      {actionNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>{actionNotice}</span>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 rounded-2xl bg-[#E8E9EE] p-1 w-fit overflow-x-auto max-w-full">
        {[
          { id: 'all', label: `Todas (${clientQuotes.length})` },
          { id: 'active', label: 'En proceso' },
          { id: 'hired', label: 'Contratadas' },
          { id: 'history', label: 'Historial cerrado' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id as typeof filter)}
            className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              filter === t.id ? 'bg-[#0B0B0D] text-white' : 'text-[#777982] hover:text-[#0B0B0D]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Side-by-side Comparison Matrix */}
      {comparedQuotes.length >= 2 && (
        <FestivaCard padding="md" className="rounded-2xl border-[#E50078]/35 overflow-x-auto">
          <div className="flex items-center justify-between pb-3 border-b border-[#D9DADF]">
            <h2 className="font-display text-lg font-bold text-[#0B0B0D] flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-[#E50078]" />
              Comparando opciones ({comparedQuotes.length})
            </h2>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="text-xs font-semibold text-[#777982] hover:text-[#0B0B0D]"
            >
              Dejar de comparar
            </button>
          </div>
          <table className="mt-3 w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#D9DADF] text-[#777982]">
                <th className="py-2 pr-4 font-semibold">Concepto</th>
                {comparedQuotes.map((cq) => (
                  <th key={cq.id} className="py-2 px-3 font-bold text-[#0B0B0D]">{cq.providerName}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D9DADF]">
              <tr>
                <td className="py-2.5 pr-4 text-[#777982]">Categoría</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 text-[#0B0B0D]">{cq.serviceCategory || 'Servicio'}</td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#777982]">Monto cotizado</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 font-mono font-bold text-[#E50078] tabular-nums">
                    {typeof cq.proposedAmount === 'number' ? formatMXN(cq.proposedAmount) : 'Pendiente'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#777982]">Anticipo solicitado</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 font-mono tabular-nums text-[#0B0B0D]">
                    {typeof cq.depositRequired === 'number' ? formatMXN(cq.depositRequired) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#777982]">Vigencia</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 text-[#0B0B0D]">{cq.validUntil ? formatDateEs(cq.validUntil) : '—'}</td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#777982]">Detalle</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 max-w-xs text-[#777982]">{cq.proposalDetails || cq.requestNotes}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </FestivaCard>
      )}

      {/* Quotes List */}
      {filteredQuotes.length === 0 ? (
        <FestivaCard padding="lg" className="rounded-2xl text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDF0F6] text-[#E50078]">
            <FileText className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-base font-bold text-[#0B0B0D]">Todavía no hay solicitudes aquí</h3>
          <p className="mt-1 text-xs text-[#777982]">
            Entra a Explorar para pedir precios reales a proveedores.
          </p>
        </FestivaCard>
      ) : (
        <div className="space-y-4">
          {filteredQuotes.map((q) => (
            <article key={q.id} className="festiva-card rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-medium text-[#777982]">
                      {q.eventName} · {q.serviceCategory || 'Servicio'}
                    </p>
                    <FestivaStatusBadge tone={QUOTE_STATUS_TONE[q.status]}>
                      {QUOTE_STATUS_LABEL[q.status]}
                    </FestivaStatusBadge>
                  </div>
                  <h3 className="mt-1 text-lg font-bold text-[#0B0B0D]">{q.providerName}</h3>
                </div>
                <div className="text-right">
                  {typeof q.proposedAmount === 'number' ? (
                    <>
                      <p className="font-mono text-xl font-bold text-[#E50078] tabular-nums">
                        {formatMXN(q.proposedAmount)}
                      </p>
                      {typeof q.depositRequired === 'number' && (
                        <p className="text-xs text-[#777982] font-mono tabular-nums">
                          Anticipo: {formatMXN(q.depositRequired)}
                        </p>
                      )}
                    </>
                  ) : (
                    <FestivaStatusBadge tone="warning">Esperando respuesta</FestivaStatusBadge>
                  )}
                </div>
              </div>

              <p className="text-xs text-[#777982]">
                <strong className="text-[#0B0B0D]">Lo que pediste:</strong> {q.requestNotes}
              </p>

              {q.proposalDetails && (
                <div className="rounded-xl border border-[#D9DADF] bg-[#F2F3F6] p-3.5 text-xs">
                  <p className="font-bold text-[#0B0B0D]">Lo que te ofrece:</p>
                  <p className="mt-1 text-[#777982]">{q.proposalDetails}</p>
                  {q.validUntil && (
                    <p className="mt-1 text-[11px] text-[#777982]">Válido hasta: {formatDateEs(q.validUntil)}</p>
                  )}
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center gap-2.5">
                {typeof q.proposedAmount === 'number' && (
                  <button
                    type="button"
                    onClick={() => toggleCompare(q.id)}
                    className={`min-h-[40px] rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      compareIds.includes(q.id)
                        ? 'border-[#E50078] bg-[#FDF0F6] text-[#0B0B0D]'
                        : 'border-[#D9DADF] bg-white text-[#0B0B0D] hover:bg-[#F2F3F6]'
                    }`}
                  >
                    {compareIds.includes(q.id) ? 'En comparador' : 'Comparar'}
                  </button>
                )}

                {q.status === 'requested' && (
                  <FestivaButton variant="danger" size="sm" onClick={() => handleUpdateQuoteStatus(q, 'cancelled')}>
                    Cancelar
                  </FestivaButton>
                )}

                {q.status === 'quoted' && (
                  <>
                    <FestivaButton variant="primary" size="sm" onClick={() => handleUpdateQuoteStatus(q, 'hired')}>
                      <Briefcase className="h-3.5 w-3.5" />
                      Elegir y contratar
                    </FestivaButton>
                    <FestivaButton variant="secondary" size="sm" onClick={() => handleUpdateQuoteStatus(q, 'accepted')}>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#E50078]" />
                      Me gusta esta opción
                    </FestivaButton>
                    <FestivaButton variant="danger" size="sm" onClick={() => handleUpdateQuoteStatus(q, 'rejected')}>
                      <XCircle className="h-3.5 w-3.5" />
                      Descartar
                    </FestivaButton>
                  </>
                )}

                {q.status === 'accepted' && (
                  <FestivaButton variant="primary" size="sm" onClick={() => handleUpdateQuoteStatus(q, 'hired')}>
                    <Briefcase className="h-3.5 w-3.5" />
                    Confirmar contratación
                  </FestivaButton>
                )}

                {q.status === 'hired' && (() => {
                  const linkedContract = contracts.find((c) => c.quoteId === q.id);
                  if (linkedContract) {
                    return (
                      <FestivaButton variant="dark" size="sm" onClick={() => onOpenContracts?.(linkedContract.id)}>
                        <FileCheck2 className="h-3.5 w-3.5 text-[#E50078]" />
                        Ver contrato · {linkedContract.folio} ({CONTRACT_STATUS_LABELS[linkedContract.status]})
                      </FestivaButton>
                    );
                  }
                  return (
                    <FestivaButton
                      variant="secondary"
                      size="sm"
                      disabled={generatingContractForId === q.id}
                      onClick={() => handleGenerateMissingContract(q)}
                    >
                      <FileCheck2 className="h-3.5 w-3.5 text-[#E50078]" />
                      {generatingContractForId === q.id ? 'Generando contrato...' : 'Generar contrato PDF'}
                    </FestivaButton>
                  );
                })()}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
