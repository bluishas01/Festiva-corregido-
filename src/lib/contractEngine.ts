import type { CancellationSplitResult, ContractStatus } from '../types/festiva.ts';

export const FESTIVA_COMMISSION_RATE = 0.10;

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  draft: 'Borrador',
  pending_provider: 'Pendiente de aceptación del proveedor',
  pending_client: 'Pendiente de aceptación del cliente',
  formalized: 'Formalizado',
  modified: 'Modificado (requiere nueva firma)',
  cancelled: 'Cancelado',
  completed: 'Finalizado',
  disputed: 'En disputa',
};

export const ACTIVE_CANCELLATION_POLICY_SUMMARY = [
  'POLÍTICA ACTIVA DE CANCELACIÓN Y MODELO DIVIDIDO FESTIVA (COMISIÓN COMERCIAL DEL 10%):',
  '1. Cancelación atribuible al Proveedor: Reembolso del 100% del monto cubierto al Cliente; $0.00 MXN para Proveedor y $0.00 MXN de cargo al Cliente.',
  '2. Cancelación por el Cliente con 30 días naturales o más de anticipación: Se retiene el 20% del monto cubierto (reembolso del 80% al Cliente). Del cargo retenido, la plataforma FESTIVA percibe el 10% y el 90% corresponde al Proveedor.',
  '3. Cancelación por el Cliente entre 15 y 29 días naturales antes del evento: Se retiene el 50% del monto cubierto (reembolso del 50% al Cliente). Del cargo retenido, el 10% corresponde a FESTIVA y el 90% al Proveedor.',
  '4. Cancelación por el Cliente con menos de 15 días naturales antes del evento: Se retiene el 100% del monto cubierto (0% reembolso al Cliente). Del cargo retenido, el 10% corresponde a FESTIVA y el 90% al Proveedor.',
  '5. Fuerza mayor acreditada o mutuo acuerdo documentado: Reembolso del 100% del monto cubierto al Cliente salvo convenio distinto formalizado en una nueva versión.',
].join('\n');

export const DEFAULT_TERMS_AND_OBLIGATIONS = [
  'OBLIGACIONES Y RESPONSABILIDADES DE LAS PARTES:',
  '1. El Proveedor se obliga a prestar el servicio contratado en la fecha, horario, ubicación y especificaciones descritas en este instrumento, garantizando calidad, puntualidad y personal suficiente.',
  '2. El Cliente se obliga a cubrir el precio total en pesos mexicanos (MXN) conforme al calendario de anticipo y saldo restante, así como a facilitar el acceso al recinto en los horarios acordados.',
  '3. Condiciones de contratación: La comisión comercial de FESTIVA aplicable a la operación es del 10% (0.10). Este contrato no se considera formalizado hasta contar con la aceptación electrónica independiente de ambas partes sobre la misma versión.',
  '4. Inmutabilidad y enmiendas: Ninguna parte podrá alterar unilateralmente el documento después de la primera aceptación. Cualquier ajuste de precio, fecha o alcance requires emitir una nueva versión y recabar nuevamente la aceptación de ambas partes.',
].join('\n');

export const MEXICAN_LEGAL_COMPLIANCE_NOTICE = [
  'MARCO LEGAL APLICABLE EN MÉXICO Y EVIDENCIA ELECTRÓNICA:',
  '- Fundamentado en los artículos 89, 89 bis, 90, 93 y 97 del Código de Comercio (mensajes de datos, atribución e integridad), artículo 1803 del Código Civil Federal (consentimiento expreso por medios electrónicos), principios técnicos de conservación de huella digital SHA-256 (referencia NOM-151-SCFI-2016) y protección de datos conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP).',
  '- AVISO EXPRESO DE FORMALIDAD: La aceptación electrónica mediante casilla de verificación y confirmación expresa constituye prueba de consentimiento en mensaje de datos dentro de FESTIVA, pero NO equivale automáticamente a una firma autógrafa ni a una firma electrónica avanzada (e.firma / FIEL) en actos donde la ley exija formalidad distinta. Si la operación lo requiere, las partes pueden registrar la referencia de su firma electrónica avanzada o certificado adicional en el campo previsto.',
].join('\n');

export interface CanonicalContractInput {
  folio: string;
  quoteId: string;
  eventId: string;
  versionNumber: number;
  generatedAtIso: string;
  clientId: string;
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  providerId: string;
  providerOwnerId: string;
  providerBusinessName: string;
  providerEmail?: string;
  providerPhone?: string;
  providerCity?: string;
  serviceCategory: string;
  serviceDescription: string;
  eventName: string;
  eventDate: string;
  eventTime?: string;
  eventLocation: string;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  commissionRate: number;
  commissionAmount: number;
  cancellationPolicySummary: string;
  termsAndObligations: string;
  legalNotice: string;
  advancedSignatureOption?: string;
}

export function round2(val: number): number {
  const safe = Number.isFinite(val) ? val : 0;
  return Math.round((safe + Number.EPSILON) * 100) / 100;
}

export function formatMoneyMXN(val: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round2(val));
}

export function computeContractFinancials(totalAmountRaw: number, depositAmountRaw: number) {
  const totalAmount = Math.max(0, round2(Number(totalAmountRaw) || 0));
  const depositAmount = Math.max(0, Math.min(totalAmount, round2(Number(depositAmountRaw) || 0)));
  const balanceAmount = round2(Math.max(0, totalAmount - depositAmount));
  const commissionRate = FESTIVA_COMMISSION_RATE;
  const commissionAmount = round2(totalAmount * commissionRate);
  return {
    totalAmount,
    depositAmount,
    balanceAmount,
    commissionRate,
    commissionAmount,
  };
}

export function buildCanonicalContractText(input: CanonicalContractInput): string {
  const norm = (s?: string) => (s || '').replace(/\r\n/g, '\n').trim();
  const financials = computeContractFinancials(input.totalAmount, input.depositAmount);

  const lines = [
    '====================================================================',
    'FESTIVA · CONTRATO DIGITAL INDIVIDUAL DE PRESTACIÓN DE SERVICIOS',
    '====================================================================',
    `FOLIO ÚNICO: ${norm(input.folio)}`,
    `ID DE CONTRATACIÓN: ${norm(input.quoteId)}`,
    `ID DE EVENTO: ${norm(input.eventId)}`,
    `VERSIÓN DEL CONTRATO: v${Number(input.versionNumber)}`,
    `FECHA Y HORA DE GENERACIÓN (UTC): ${norm(input.generatedAtIso)}`,
    'MONEDA: MXN (Pesos Mexicanos)',
    '',
    '1. DATOS COMPLETOS DEL CLIENTE',
    `- UID Autenticado: ${norm(input.clientId)}`,
    `- Nombre / Razón Social: ${norm(input.clientName)}`,
    `- Correo electrónico: ${norm(input.clientEmail) || 'No registrado'}`,
    `- Teléfono de contacto: ${norm(input.clientPhone) || 'No registrado'}`,
    '',
    '2. DATOS COMPLETOS DEL PROVEEDOR',
    `- ID Proveedor: ${norm(input.providerId)} (Propietario UID: ${norm(input.providerOwnerId)})`,
    `- Nombre comercial: ${norm(input.providerBusinessName)}`,
    `- Correo electrónico: ${norm(input.providerEmail) || 'No registrado'}`,
    `- Teléfono comercial: ${norm(input.providerPhone) || 'No registrado'}`,
    `- Ciudad / Plaza: ${norm(input.providerCity) || 'Guanajuato, México'}`,
    '',
    '3. DETALLES DEL EVENTO Y SERVICIO CONTRATADO',
    `- Evento: ${norm(input.eventName)}`,
    `- Categoría del servicio: ${norm(input.serviceCategory)}`,
    `- Fecha del evento: ${norm(input.eventDate)}`,
    `- Horario previsto: ${norm(input.eventTime) || 'Por confirmar dentro de la jornada del evento'}`,
    `- Ubicación del evento: ${norm(input.eventLocation)}`,
    `- Descripción específica del servicio:`,
    norm(input.serviceDescription),
    '',
    '4. CONDICIONES ECONÓMICAS (MXN)',
    `- Precio total pactado: ${formatMoneyMXN(financials.totalAmount)} (${financials.totalAmount.toFixed(2)} MXN)`,
    `- Anticipo requerido: ${formatMoneyMXN(financials.depositAmount)} (${financials.depositAmount.toFixed(2)} MXN)`,
    `- Saldo restante por cubrir: ${formatMoneyMXN(financials.balanceAmount)} (${financials.balanceAmount.toFixed(2)} MXN)`,
    `- Comisión comercial inicial FESTIVA (${(FESTIVA_COMMISSION_RATE * 100).toFixed(0)}%): ${formatMoneyMXN(financials.commissionAmount)} (${financials.commissionAmount.toFixed(2)} MXN · tasa ${FESTIVA_COMMISSION_RATE.toFixed(2)})`,
    '',
    '5. CONDICIONES DE CONTRATACIÓN, OBLIGACIONES Y RESPONSABILIDADES',
    norm(input.termsAndObligations),
    '',
    '6. POLÍTICA DE CANCELACIÓN VIGENTE Y MODELO DIVIDIDO',
    norm(input.cancellationPolicySummary),
    '',
    '7. MARCO LEGAL Y FIRMA ELECTRÓNICA OPCIONAL',
    norm(input.legalNotice),
    `- Referencia opcional de firma electrónica avanzada (e.firma / FIEL / certificado): ${norm(input.advancedSignatureOption) || 'No requerida / Pendiente opcional'}`,
    '====================================================================',
  ];

  return lines.join('\n');
}

export function calculateCancellationSplit(params: {
  totalAmount: number;
  amountCovered: number;
  eventDate: string;
  cancelledByRole: 'client' | 'provider' | 'admin';
  mutualForceMajeure?: boolean;
  referenceDateIso?: string;
}): CancellationSplitResult {
  const total = Math.max(0, round2(params.totalAmount));
  const covered = Math.max(0, Math.min(total, round2(params.amountCovered)));
  const refDate = params.referenceDateIso ? new Date(params.referenceDateIso) : new Date();
  const evDate = new Date(`${params.eventDate.slice(0, 10)}T12:00:00Z`);
  const diffMs = evDate.getTime() - refDate.getTime();
  const daysBeforeEvent = Number.isNaN(diffMs) ? 0 : Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  const mutualForceMajeure = Boolean(params.mutualForceMajeure);

  if (mutualForceMajeure) {
    return {
      amountCovered: covered,
      daysBeforeEvent,
      cancelledByRole: params.cancelledByRole,
      mutualForceMajeure: true,
      commissionRate: FESTIVA_COMMISSION_RATE,
      splitClientRefund: covered,
      splitProviderPayout: 0,
      splitPlatformFee: 0,
      splitPolicyTier: 'Tramo 5 · Mutuo acuerdo / Fuerza mayor (100% reembolso al cliente)',
    };
  }

  if (params.cancelledByRole === 'provider') {
    return {
      amountCovered: covered,
      daysBeforeEvent,
      cancelledByRole: 'provider',
      mutualForceMajeure: false,
      commissionRate: FESTIVA_COMMISSION_RATE,
      splitClientRefund: covered,
      splitProviderPayout: 0,
      splitPlatformFee: 0,
      splitPolicyTier: 'Tramo 1 · Cancelación por proveedor (100% reembolso al cliente)',
    };
  }

  let retentionRatio = 1.0;
  let tierLabel = 'Tramo 4 · Cliente cancela con menos de 15 días (100% retenido)';

  if (daysBeforeEvent >= 30) {
    retentionRatio = 0.2;
    tierLabel = 'Tramo 2 · Cliente cancela con >= 30 días (20% retenido / 80% reembolso)';
  } else if (daysBeforeEvent >= 15) {
    retentionRatio = 0.5;
    tierLabel = 'Tramo 3 · Cliente cancela entre 15 y 29 días (50% retenido / 50% reembolso)';
  }

  const retainedAmount = round2(covered * retentionRatio);
  const splitClientRefund = round2(Math.max(0, covered - retainedAmount));
  const splitPlatformFee = round2(retainedAmount * FESTIVA_COMMISSION_RATE);
  const splitProviderPayout = round2(Math.max(0, retainedAmount - splitPlatformFee));

  return {
    amountCovered: covered,
    daysBeforeEvent,
    cancelledByRole: params.cancelledByRole,
    mutualForceMajeure: false,
    commissionRate: FESTIVA_COMMISSION_RATE,
    splitClientRefund,
    splitProviderPayout,
    splitPlatformFee,
    splitPolicyTier: tierLabel,
  };
}
