import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, getAuthHeaders, handleFirestoreError, OperationType } from './firebase';
import {
  ACTIVE_CANCELLATION_POLICY_SUMMARY,
  DEFAULT_TERMS_AND_OBLIGATIONS,
  MEXICAN_LEGAL_COMPLIANCE_NOTICE,
} from './contractEngine';
import type {
  CancellationSplitResult,
  ContractAcceptance,
  ContractEventType,
  ContractPartyRole,
  ContractRecord,
  ContractStatus,
  ContractVersion,
  FestivaEvent,
  ProviderProfile,
  Quote,
  UserProfile,
} from '../types/festiva';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

async function postAuthedJson<T>(url: string, body: unknown): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Error en solicitud (${res.status})`);
  }
  return data;
}

export interface PreparedContractResponse {
  folio: string;
  versionNumber: number;
  generatedAtIso: string;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  commissionRate: number;
  commissionAmount: number;
  cancellationPolicySummary: string;
  termsAndObligations: string;
  legalNotice: string;
  canonicalText: string;
  documentSha256: string;
  integritySeal: string;
}

export async function generateContractFromQuote(params: {
  quote: Quote;
  actorUid: string;
  actorName: string;
  actorRole: 'client' | 'provider' | 'admin';
  clientProfile?: UserProfile | null;
  clientEmailFallback?: string;
  eventRecord?: FestivaEvent | null;
  providerRecord?: ProviderProfile | null;
  initialStatus?: 'draft' | 'pending_provider' | 'pending_client';
}): Promise<{ contractId: string; folio: string; alreadyExisted: boolean }> {
  const { quote } = params;
  const contractId = `ct_${quote.id}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const existingSnap = await getDoc(doc(db, 'contracts', contractId));
  if (existingSnap.exists()) {
    const existingData = existingSnap.data() as ContractRecord;
    return { contractId, folio: existingData.folio, alreadyExisted: true };
  }

  const totalAmount = Number(quote.proposedAmount) || 0;
  const depositAmount = Math.min(totalAmount, Math.max(0, Number(quote.depositRequired) || 0));
  const serviceDescription = [
    quote.requestedPackage ? `Paquete: ${quote.requestedPackage}.` : '',
    quote.proposalDetails || '',
    quote.requestNotes ? `Alcance solicitado: ${quote.requestNotes}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2500);

  const clientEmail =
    params.clientProfile?.email ||
    (params.actorUid === quote.clientId ? params.clientEmailFallback || '' : '');
  const clientPhone = params.clientProfile?.phone || '';

  const prepared = await postAuthedJson<PreparedContractResponse>('/api/contracts/prepare', {
    quoteId: quote.id,
    eventId: quote.eventId,
    versionNumber: 1,
    clientId: quote.clientId,
    clientName: quote.clientName,
    clientEmail,
    clientPhone,
    providerId: quote.providerId,
    providerOwnerId: quote.providerOwnerId,
    providerBusinessName: quote.providerName,
    providerEmail: params.providerRecord?.contactEmail || '',
    providerPhone: params.providerRecord?.contactPhone || params.providerRecord?.whatsapp || '',
    providerCity: params.providerRecord
      ? `${params.providerRecord.city}, ${params.providerRecord.state}`
      : 'Acámbaro, Guanajuato',
    serviceCategory: quote.serviceCategory || 'Servicios para eventos',
    serviceDescription: serviceDescription || 'Prestación de servicios conforme a propuesta aceptada en FESTIVA.',
    eventName: quote.eventName,
    eventDate: quote.eventDate || params.eventRecord?.date || 'Por confirmar',
    eventTime: params.eventRecord?.time || '',
    eventLocation: quote.eventLocation || params.eventRecord?.location || 'Por confirmar',
    totalAmount,
    depositAmount,
    cancellationPolicySummary: ACTIVE_CANCELLATION_POLICY_SUMMARY,
    termsAndObligations: DEFAULT_TERMS_AND_OBLIGATIONS,
  });

  const versionId = makeId(`${contractId}_v1`);
  const status: ContractStatus = params.initialStatus || 'pending_provider';

  const contractDoc = {
    folio: prepared.folio,
    quoteId: quote.id,
    eventId: quote.eventId,
    clientId: quote.clientId,
    clientName: quote.clientName.slice(0, 120),
    clientEmail: clientEmail.slice(0, 160),
    clientPhone: clientPhone.slice(0, 30),
    providerId: quote.providerId,
    providerOwnerId: quote.providerOwnerId,
    providerBusinessName: quote.providerName.slice(0, 140),
    providerEmail: (params.providerRecord?.contactEmail || '').slice(0, 160),
    providerPhone: (params.providerRecord?.contactPhone || params.providerRecord?.whatsapp || '').slice(0, 30),
    providerCity: (params.providerRecord
      ? `${params.providerRecord.city}, ${params.providerRecord.state}`
      : 'Acámbaro, Guanajuato'
    ).slice(0, 100),
    serviceCategory: (quote.serviceCategory || 'Servicios para eventos').slice(0, 80),
    serviceDescription: (serviceDescription || 'Prestación de servicios conforme a cotización confirmada.').slice(0, 2500),
    eventName: quote.eventName.slice(0, 160),
    eventDate: (quote.eventDate || params.eventRecord?.date || 'Por confirmar').slice(0, 30),
    eventTime: (params.eventRecord?.time || '').slice(0, 20),
    eventLocation: (quote.eventLocation || params.eventRecord?.location || 'Por confirmar').slice(0, 200),
    totalAmount: prepared.totalAmount,
    depositAmount: prepared.depositAmount,
    balanceAmount: prepared.balanceAmount,
    currency: 'MXN' as const,
    commissionRate: prepared.commissionRate,
    commissionAmount: prepared.commissionAmount,
    cancellationPolicySummary: prepared.cancellationPolicySummary,
    termsAndObligations: prepared.termsAndObligations,
    legalNotice: prepared.legalNotice || MEXICAN_LEGAL_COMPLIANCE_NOTICE,
    currentVersion: 1,
    currentVersionId: versionId,
    currentSha256: prepared.documentSha256,
    integritySeal: prepared.integritySeal,
    status,
    clientAcceptedVersion: 0,
    providerAcceptedVersion: 0,
    clientAcceptedAtIso: '',
    providerAcceptedAtIso: '',
    formalizedAtIso: '',
    cancellationReason: '',
    cancelledByRole: '' as const,
    splitClientRefund: 0,
    splitProviderPayout: 0,
    splitPlatformFee: 0,
    splitPolicyTier: '',
    disputeReason: '',
    advancedSignatureOption: '',
    generatedAtIso: prepared.generatedAtIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    // Write parent contract first so security rules on child/audit collections can verify exists(/contracts/{id})
    await setDoc(doc(db, 'contracts', contractId), contractDoc);

    const batch = writeBatch(db);
    batch.set(doc(db, 'contractVersions', versionId), {
      contractId,
      folio: prepared.folio,
      versionNumber: 1,
      clientId: quote.clientId,
      providerOwnerId: quote.providerOwnerId,
      createdByUid: params.actorUid,
      createdByRole: params.actorRole,
      changeSummary: 'Generación automática inicial al confirmar contratación.',
      canonicalText: prepared.canonicalText,
      documentSha256: prepared.documentSha256,
      integritySeal: prepared.integritySeal,
      totalAmount: prepared.totalAmount,
      depositAmount: prepared.depositAmount,
      balanceAmount: prepared.balanceAmount,
      commissionRate: prepared.commissionRate,
      commissionAmount: prepared.commissionAmount,
      serviceDescription: contractDoc.serviceDescription,
      eventDate: contractDoc.eventDate,
      eventTime: contractDoc.eventTime,
      eventLocation: contractDoc.eventLocation,
      cancellationPolicySummary: prepared.cancellationPolicySummary,
      termsAndObligations: prepared.termsAndObligations,
      advancedSignatureOption: '',
      generatedAtIso: prepared.generatedAtIso,
      createdAt: serverTimestamp(),
    });

    const evId = makeId('ce');
    batch.set(doc(db, 'contractEvents', evId), {
      contractId,
      folio: prepared.folio,
      clientId: quote.clientId,
      providerOwnerId: quote.providerOwnerId,
      versionNumber: 1,
      eventType: 'generated' as ContractEventType,
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      actorName: params.actorName.slice(0, 120),
      summary: `Contrato ${prepared.folio} v1 generado automáticamente (${status === 'draft' ? 'Borrador' : 'Pendiente de aceptación'}).`,
      documentSha256: prepared.documentSha256,
      createdAt: serverTimestamp(),
    });

    // Notify both parties (or counterparty) when signature is required
    if (status !== 'draft') {
      const counterpartyUid =
        params.actorUid === quote.clientId ? quote.providerOwnerId : quote.clientId;
      if (counterpartyUid && counterpartyUid !== 'demo') {
        batch.set(doc(collection(db, 'notifications')), {
          userId: counterpartyUid,
          title: `Contrato pendiente de firma (${prepared.folio})`,
          body: `${quote.eventName} · Requiere tu revisión y aceptación electrónica en FESTIVA.`,
          type: 'contract',
          read: false,
          linkTab: 'contracts',
          contractId,
          createdAt: serverTimestamp(),
        });
      }
      batch.set(doc(collection(db, 'notifications')), {
        userId: params.actorUid,
        title: `Contrato ${prepared.folio} generado`,
        body: `Ya puedes revisar el contrato de ${quote.providerName} y registrar tu aceptación electrónica.`,
        type: 'contract',
        read: false,
        linkTab: 'contracts',
        contractId,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { contractId, folio: prepared.folio, alreadyExisted: false };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `contracts/${contractId}`);
  }
}

export async function submitElectronicAcceptance(params: {
  contract: ContractRecord;
  version: ContractVersion;
  partyRole: ContractPartyRole;
  actorUid: string;
  actorName: string;
  checkboxConfirmed: boolean;
  expressConsentConfirmed: boolean;
  legalDisclaimerAck: boolean;
  advancedSignatureRef?: string;
}): Promise<{ status: ContractStatus; formalized: boolean; acceptedAtIso: string }> {
  const { contract, version, partyRole } = params;

  const verified = await postAuthedJson<{
    verified: boolean;
    acceptedByUid: string;
    acceptedByEmail: string;
    documentSha256: string;
    acceptedAtIso: string;
    evidenceSeal: string;
  }>('/api/contracts/verify-acceptance', {
    contractId: contract.id,
    versionNumber: contract.currentVersion,
    clientId: contract.clientId,
    providerOwnerId: contract.providerOwnerId,
    partyRole,
    checkboxConfirmed: params.checkboxConfirmed,
    expressConsentConfirmed: params.expressConsentConfirmed,
    canonicalText: version.canonicalText,
    expectedSha256: contract.currentSha256,
  });

  const otherPartyAccepted =
    partyRole === 'client'
      ? contract.providerAcceptedVersion === contract.currentVersion
      : contract.clientAcceptedVersion === contract.currentVersion;

  const nextStatus: ContractStatus = otherPartyAccepted
    ? 'formalized'
    : partyRole === 'client'
      ? 'pending_provider'
      : 'pending_client';

  const acceptanceId = `${contract.id}_v${contract.currentVersion}_${partyRole}`.slice(0, 128);
  const counterpartyUid = partyRole === 'client' ? contract.providerOwnerId : contract.clientId;

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'contractAcceptances', acceptanceId), {
      contractId: contract.id,
      versionId: version.id,
      versionNumber: contract.currentVersion,
      clientId: contract.clientId,
      providerOwnerId: contract.providerOwnerId,
      partyRole,
      acceptedByUid: verified.acceptedByUid,
      acceptedByName: params.actorName.slice(0, 120),
      acceptedByEmail: verified.acceptedByEmail.slice(0, 160),
      checkboxConfirmed: true,
      expressConsentConfirmed: true,
      documentSha256: verified.documentSha256,
      evidenceSeal: verified.evidenceSeal,
      advancedSignatureRef: (params.advancedSignatureRef || '').trim().slice(0, 200),
      legalDisclaimerAck: Boolean(params.legalDisclaimerAck),
      acceptedAtIso: verified.acceptedAtIso,
      acceptedAt: serverTimestamp(),
    });

    const contractPatch: Record<string, unknown> = {
      status: nextStatus,
      formalizedAtIso: otherPartyAccepted ? verified.acceptedAtIso : '',
      updatedAt: serverTimestamp(),
    };
    if (partyRole === 'client') {
      contractPatch.clientAcceptedVersion = contract.currentVersion;
      contractPatch.clientAcceptedAtIso = verified.acceptedAtIso;
    } else {
      contractPatch.providerAcceptedVersion = contract.currentVersion;
      contractPatch.providerAcceptedAtIso = verified.acceptedAtIso;
    }
    batch.update(doc(db, 'contracts', contract.id), contractPatch);

    batch.set(doc(db, 'contractEvents', makeId('ce')), {
      contractId: contract.id,
      folio: contract.folio,
      clientId: contract.clientId,
      providerOwnerId: contract.providerOwnerId,
      versionNumber: contract.currentVersion,
      eventType: (partyRole === 'client' ? 'client_accepted' : 'provider_accepted') as ContractEventType,
      actorUid: params.actorUid,
      actorRole: partyRole,
      actorName: params.actorName.slice(0, 120),
      summary: `${partyRole === 'client' ? 'Cliente' : 'Proveedor'} aceptó electrónicamente v${contract.currentVersion} (SHA-256 ${verified.documentSha256.slice(0, 12)}...).`,
      documentSha256: verified.documentSha256,
      createdAt: serverTimestamp(),
    });

    if (otherPartyAccepted) {
      batch.set(doc(db, 'contractEvents', makeId('ce')), {
        contractId: contract.id,
        folio: contract.folio,
        clientId: contract.clientId,
        providerOwnerId: contract.providerOwnerId,
        versionNumber: contract.currentVersion,
        eventType: 'formalized' as ContractEventType,
        actorUid: params.actorUid,
        actorRole: partyRole,
        actorName: params.actorName.slice(0, 120),
        summary: `Contrato ${contract.folio} v${contract.currentVersion} formalizado con aceptación de ambas partes.`,
        documentSha256: verified.documentSha256,
        createdAt: serverTimestamp(),
      });
    }

    if (counterpartyUid && counterpartyUid !== 'demo') {
      batch.set(doc(collection(db, 'notifications')), {
        userId: counterpartyUid,
        title: otherPartyAccepted
          ? `Contrato formalizado (${contract.folio})`
          : `Tu firma pendiente en contrato ${contract.folio}`,
        body: otherPartyAccepted
          ? `Ambas partes aceptaron la versión v${contract.currentVersion}. Tu contratación está formalizada.`
          : `${params.actorName} ya aceptó la versión v${contract.currentVersion}. Falta tu aceptación electrónica.`,
        type: 'contract',
        read: false,
        linkTab: 'contracts',
        contractId: contract.id,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return {
      status: nextStatus,
      formalized: otherPartyAccepted,
      acceptedAtIso: verified.acceptedAtIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `contracts/${contract.id}`);
  }
}

export async function emitNewContractVersion(params: {
  contract: ContractRecord;
  actorUid: string;
  actorName: string;
  actorRole: 'client' | 'provider' | 'admin';
  changeSummary: string;
  updates: {
    serviceDescription: string;
    eventDate: string;
    eventTime: string;
    eventLocation: string;
    totalAmount: number;
    depositAmount: number;
    cancellationPolicySummary: string;
    termsAndObligations: string;
    advancedSignatureOption?: string;
  };
}): Promise<{ nextVersion: number; documentSha256: string }> {
  const { contract, updates } = params;
  const nextVersion = contract.currentVersion + 1;

  const prepared = await postAuthedJson<PreparedContractResponse>('/api/contracts/prepare', {
    folio: contract.folio,
    quoteId: contract.quoteId,
    eventId: contract.eventId,
    versionNumber: nextVersion,
    clientId: contract.clientId,
    clientName: contract.clientName,
    clientEmail: contract.clientEmail || '',
    clientPhone: contract.clientPhone || '',
    providerId: contract.providerId,
    providerOwnerId: contract.providerOwnerId,
    providerBusinessName: contract.providerBusinessName,
    providerEmail: contract.providerEmail || '',
    providerPhone: contract.providerPhone || '',
    providerCity: contract.providerCity || 'Acámbaro, Guanajuato',
    serviceCategory: contract.serviceCategory,
    serviceDescription: updates.serviceDescription,
    eventName: contract.eventName,
    eventDate: updates.eventDate,
    eventTime: updates.eventTime,
    eventLocation: updates.eventLocation,
    totalAmount: updates.totalAmount,
    depositAmount: updates.depositAmount,
    cancellationPolicySummary: updates.cancellationPolicySummary,
    termsAndObligations: updates.termsAndObligations,
    advancedSignatureOption: updates.advancedSignatureOption || '',
  });

  const nextVersionId = makeId(`${contract.id}_v${nextVersion}`);
  const counterpartyUid = params.actorUid === contract.clientId ? contract.providerOwnerId : contract.clientId;

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'contractVersions', nextVersionId), {
      contractId: contract.id,
      folio: contract.folio,
      versionNumber: nextVersion,
      clientId: contract.clientId,
      providerOwnerId: contract.providerOwnerId,
      createdByUid: params.actorUid,
      createdByRole: params.actorRole,
      changeSummary: params.changeSummary.trim().slice(0, 400),
      canonicalText: prepared.canonicalText,
      documentSha256: prepared.documentSha256,
      integritySeal: prepared.integritySeal,
      totalAmount: prepared.totalAmount,
      depositAmount: prepared.depositAmount,
      balanceAmount: prepared.balanceAmount,
      commissionRate: prepared.commissionRate,
      commissionAmount: prepared.commissionAmount,
      serviceDescription: updates.serviceDescription.trim().slice(0, 2500),
      eventDate: updates.eventDate.trim().slice(0, 30),
      eventTime: updates.eventTime.trim().slice(0, 20),
      eventLocation: updates.eventLocation.trim().slice(0, 200),
      cancellationPolicySummary: prepared.cancellationPolicySummary,
      termsAndObligations: prepared.termsAndObligations,
      advancedSignatureOption: (updates.advancedSignatureOption || '').trim().slice(0, 200),
      generatedAtIso: prepared.generatedAtIso,
      createdAt: serverTimestamp(),
    });

    batch.update(doc(db, 'contracts', contract.id), {
      serviceDescription: updates.serviceDescription.trim().slice(0, 2500),
      eventDate: updates.eventDate.trim().slice(0, 30),
      eventTime: updates.eventTime.trim().slice(0, 20),
      eventLocation: updates.eventLocation.trim().slice(0, 200),
      totalAmount: prepared.totalAmount,
      depositAmount: prepared.depositAmount,
      balanceAmount: prepared.balanceAmount,
      commissionAmount: prepared.commissionAmount,
      cancellationPolicySummary: prepared.cancellationPolicySummary,
      termsAndObligations: prepared.termsAndObligations,
      advancedSignatureOption: (updates.advancedSignatureOption || '').trim().slice(0, 200),
      currentVersion: nextVersion,
      currentVersionId: nextVersionId,
      currentSha256: prepared.documentSha256,
      integritySeal: prepared.integritySeal,
      status: 'modified',
      clientAcceptedVersion: 0,
      providerAcceptedVersion: 0,
      clientAcceptedAtIso: '',
      providerAcceptedAtIso: '',
      formalizedAtIso: '',
      generatedAtIso: prepared.generatedAtIso,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'contractEvents', makeId('ce')), {
      contractId: contract.id,
      folio: contract.folio,
      clientId: contract.clientId,
      providerOwnerId: contract.providerOwnerId,
      versionNumber: nextVersion,
      eventType: 'amended' as ContractEventType,
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      actorName: params.actorName.slice(0, 120),
      summary: `Nueva versión v${nextVersion} emitida (${params.changeSummary.trim().slice(0, 240)}). Se reinician las aceptaciones de ambas partes.`,
      documentSha256: prepared.documentSha256,
      createdAt: serverTimestamp(),
    });

    if (counterpartyUid && counterpartyUid !== 'demo') {
      batch.set(doc(collection(db, 'notifications')), {
        userId: counterpartyUid,
        title: `Nueva versión v${nextVersion} en contrato ${contract.folio}`,
        body: `${params.actorName} actualizó las condiciones. Se requiere nueva aceptación de ambas partes.`,
        type: 'contract',
        read: false,
        linkTab: 'contracts',
        contractId: contract.id,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { nextVersion, documentSha256: prepared.documentSha256 };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `contracts/${contract.id}`);
  }
}

export async function previewCancellationSplit(params: {
  contract: ContractRecord;
  amountCovered: number;
  cancelledByRole: 'client' | 'provider' | 'admin';
  mutualForceMajeure: boolean;
}): Promise<CancellationSplitResult> {
  const res = await postAuthedJson<{ split: CancellationSplitResult }>('/api/contracts/calculate-cancellation', {
    clientId: params.contract.clientId,
    providerOwnerId: params.contract.providerOwnerId,
    totalAmount: params.contract.totalAmount,
    amountCovered: params.amountCovered,
    eventDate: params.contract.eventDate,
    cancelledByRole: params.cancelledByRole,
    mutualForceMajeure: params.mutualForceMajeure,
  });
  return res.split;
}

export async function cancelContractWithSplit(params: {
  contract: ContractRecord;
  actorUid: string;
  actorName: string;
  cancelledByRole: 'client' | 'provider';
  cancellationReason: string;
  amountCovered: number;
  mutualForceMajeure: boolean;
}): Promise<CancellationSplitResult> {
  const split = await previewCancellationSplit({
    contract: params.contract,
    amountCovered: params.amountCovered,
    cancelledByRole: params.cancelledByRole,
    mutualForceMajeure: params.mutualForceMajeure,
  });

  const counterpartyUid =
    params.cancelledByRole === 'client' ? params.contract.providerOwnerId : params.contract.clientId;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'contracts', params.contract.id), {
      status: 'cancelled',
      cancellationReason: params.cancellationReason.trim().slice(0, 500),
      cancelledByRole: params.cancelledByRole,
      splitClientRefund: split.splitClientRefund,
      splitProviderPayout: split.splitProviderPayout,
      splitPlatformFee: split.splitPlatformFee,
      splitPolicyTier: split.splitPolicyTier.slice(0, 160),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'contractEvents', makeId('ce')), {
      contractId: params.contract.id,
      folio: params.contract.folio,
      clientId: params.contract.clientId,
      providerOwnerId: params.contract.providerOwnerId,
      versionNumber: params.contract.currentVersion,
      eventType: 'cancelled' as ContractEventType,
      actorUid: params.actorUid,
      actorRole: params.cancelledByRole,
      actorName: params.actorName.slice(0, 120),
      summary: `Contrato cancelado (${split.splitPolicyTier}). Cliente: $${split.splitClientRefund.toFixed(2)} | Proveedor: $${split.splitProviderPayout.toFixed(2)} | FESTIVA: $${split.splitPlatformFee.toFixed(2)} MXN.`,
      documentSha256: params.contract.currentSha256,
      createdAt: serverTimestamp(),
    });

    if (counterpartyUid && counterpartyUid !== 'demo') {
      batch.set(doc(collection(db, 'notifications')), {
        userId: counterpartyUid,
        title: `Contrato cancelado (${params.contract.folio})`,
        body: `Se registró la cancelación y el desglose dividido de montos en FESTIVA.`,
        type: 'contract',
        read: false,
        linkTab: 'contracts',
        contractId: params.contract.id,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return split;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `contracts/${params.contract.id}`);
  }
}

export async function updateContractLifecycleState(params: {
  contract: ContractRecord;
  nextStatus: 'completed' | 'disputed';
  disputeReason?: string;
  actorUid: string;
  actorName: string;
  actorRole: 'client' | 'provider' | 'admin';
}): Promise<void> {
  const { contract, nextStatus } = params;
  try {
    const batch = writeBatch(db);
    if (nextStatus === 'completed') {
      batch.update(doc(db, 'contracts', contract.id), {
        status: 'completed',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'contracts', contract.id), {
        status: 'disputed',
        disputeReason: (params.disputeReason || '').trim().slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'contractEvents', makeId('ce')), {
      contractId: contract.id,
      folio: contract.folio,
      clientId: contract.clientId,
      providerOwnerId: contract.providerOwnerId,
      versionNumber: contract.currentVersion,
      eventType: nextStatus as ContractEventType,
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      actorName: params.actorName.slice(0, 120),
      summary:
        nextStatus === 'completed'
          ? `Servicio marcado como finalizado por ${params.actorName}.`
          : `Contrato marcado en disputa: ${(params.disputeReason || '').trim().slice(0, 260)}`,
      documentSha256: contract.currentSha256,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `contracts/${contract.id}`);
  }
}

export async function verifyContractIntegrityServer(params: {
  contract: ContractRecord;
  version: ContractVersion;
}): Promise<{
  valid: boolean;
  storedSha256: string;
  computedFromFieldsSha256: string;
  computedFromStoredTextSha256: string;
  sealMatchesCurrentKey: boolean;
  sealMatchesAnyValidKey?: boolean;
  sealValidatedByRotatedKey?: boolean;
  verifiedAtIso: string;
}> {
  return postAuthedJson('/api/contracts/verify-integrity', {
    contract: params.contract,
    version: params.version,
  });
}

export async function downloadContractPdf(params: {
  contract: ContractRecord;
  version: ContractVersion | null;
  acceptances: ContractAcceptance[];
  actorUid?: string;
  actorName?: string;
  actorRole?: 'client' | 'provider' | 'admin';
}): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/contracts/pdf', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      contract: params.contract,
      version: params.version,
      acceptances: params.acceptances,
    }),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'No se pudo generar el PDF del contrato.');
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const ver = params.version?.versionNumber ?? params.contract.currentVersion;
  a.href = url;
  a.download = `FESTIVA-Contrato-${params.contract.folio}-v${ver}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  if (params.actorUid && params.actorName && params.actorRole) {
    try {
      await setDoc(doc(db, 'contractEvents', makeId('ce')), {
        contractId: params.contract.id,
        folio: params.contract.folio,
        clientId: params.contract.clientId,
        providerOwnerId: params.contract.providerOwnerId,
        versionNumber: ver,
        eventType: 'pdf_downloaded' as ContractEventType,
        actorUid: params.actorUid,
        actorRole: params.actorRole,
        actorName: params.actorName.slice(0, 120),
        summary: `PDF de la versión v${ver} descargado por ${params.actorName}.`,
        documentSha256: params.version?.documentSha256 || params.contract.currentSha256,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking audit log on download
    }
  }
}

export async function promoteDraftToPending(params: {
  contract: ContractRecord;
  actorUid: string;
  actorName: string;
  actorRole: 'client' | 'provider';
}): Promise<void> {
  const nextStatus: ContractStatus = params.actorRole === 'client' ? 'pending_provider' : 'pending_client';
  const counterpartyUid = params.actorRole === 'client' ? params.contract.providerOwnerId : params.contract.clientId;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'contracts', params.contract.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'contractEvents', makeId('ce')), {
      contractId: params.contract.id,
      folio: params.contract.folio,
      clientId: params.contract.clientId,
      providerOwnerId: params.contract.providerOwnerId,
      versionNumber: params.contract.currentVersion,
      eventType: 'sent' as ContractEventType,
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      actorName: params.actorName.slice(0, 120),
      summary: `Contrato enviado a revisión y aceptación electrónica de las partes.`,
      documentSha256: params.contract.currentSha256,
      createdAt: serverTimestamp(),
    });
    if (counterpartyUid && counterpartyUid !== 'demo') {
      batch.set(doc(collection(db, 'notifications')), {
        userId: counterpartyUid,
        title: `Contrato listo para firma (${params.contract.folio})`,
        body: `${params.contract.eventName} · Revisa el documento y registra tu aceptación.`,
        type: 'contract',
        read: false,
        linkTab: 'contracts',
        contractId: params.contract.id,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `contracts/${params.contract.id}`);
  }
}
