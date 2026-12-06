import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import dotenv from 'dotenv';
import PDFDocument from 'pdfkit';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { GoogleGenAI, Type } from '@google/genai';
import {
  ACTIVE_CANCELLATION_POLICY_SUMMARY,
  CONTRACT_STATUS_LABELS,
  DEFAULT_TERMS_AND_OBLIGATIONS,
  FESTIVA_COMMISSION_RATE,
  MEXICAN_LEGAL_COMPLIANCE_NOTICE,
  buildCanonicalContractText,
  calculateCancellationSplit,
  computeContractFinancials,
  formatMoneyMXN,
  type CanonicalContractInput,
} from './src/lib/contractEngine.ts';
import type { ContractAcceptance, ContractRecord, ContractVersion } from './src/types/festiva.ts';

dotenv.config();

function getContractSealSecret(): string {
  const configured = process.env.CONTRACT_SEAL_SECRET?.trim();
  if (!configured || configured.length < 16) {
    throw new Error('CONTRACT_SEAL_SECRET debe configurarse de forma persistente (mínimo 16 caracteres) para generar o verificar sellos de contratos.');
  }
  return configured;
}

function sha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function signContractHmac(scope: string, payload: string): string {
  return crypto
    .createHmac('sha256', getContractSealSecret())
    .update(`${scope}:${payload}`, 'utf8')
    .digest('hex');
}


function requireContractSealConfig(_req: Request, res: Response, next: NextFunction): void {
  const configured = process.env.CONTRACT_SEAL_SECRET?.trim();
  if (!configured || configured.length < 16) {
    res.status(503).json({ error: 'Los contratos digitales están temporalmente deshabilitados: falta configurar CONTRACT_SEAL_SECRET persistente (mínimo 16 caracteres). No se generarán sellos temporales.' });
    return;
  }
  next();
}

function generateUniqueFolio(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `FST-${year}-${suffix}`;
}

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(configPath)) {
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
  if (raw.projectId && raw.projectId !== 'remixed-project-id') {
    firebaseProjectId = raw.projectId;
  }
}

const adminApp = firebaseProjectId
  ? (getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId }))
  : null;
const adminAuth = adminApp ? getAuth(adminApp) : null;


interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  if (!adminAuth) {
    res.status(503).json({ error: 'Firebase Auth no está configurado en el servidor.' });
    return;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Se requiere sesión iniciada para acceder a este recurso.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token de autenticación vacío.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Sesión inválida o expirada. Vuelve a iniciar sesión.' });
  }
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = req.user;
  if (!user || user.email_verified !== true || (user.admin !== true && user.super_admin !== true)) {
    res.status(403).json({ error: 'Acceso denegado. Permisos administrativos verificados requeridos.' });
    return;
  }
  next();
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = 3000;

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'FESTIVA', region: 'Guanajuato, MX' });
  });

  // Server-side admin role verification (never trust UI-only checks)
  app.get('/api/admin/verify', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    res.json({
      authorized: true,
      uid: req.user?.uid,
      email: req.user?.email,
      role: req.user?.super_admin === true ? 'super_admin' : 'admin',
      verifiedAt: new Date().toISOString(),
    });
  });

  // Payments architecture status endpoint (never simulates fake card charges)
  app.get('/api/payments/config', requireAuth, (_req: Request, res: Response) => {
    const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.trim());
    const mercadoPagoConfigured = Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN && process.env.MERCADOPAGO_ACCESS_TOKEN.trim());
    const cardGatewayReady = false;

    res.json({
      currency: 'MXN',
      cardGatewayReady,
      providers: {
        stripe: stripeConfigured,
        mercadoPago: mercadoPagoConfigured,
      },
      availableMethods: [
        { id: 'bank_transfer', label: 'Transferencia bancaria (SPEI)', enabled: true },
        { id: 'cash', label: 'Pago directo / efectivo con comprobante', enabled: true },
        {
          id: 'card_gateway_pending',
          label: 'Pago con tarjeta en línea',
          enabled: false,
          notice: 'La integración de cobro y confirmación por webhook aún no está terminada. No se aceptan pagos con tarjeta por ahora.',
        },
      ],
    });
  });

  app.post('/api/payments/prepare-intent', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { amount, eventId, quoteId } = req.body as {
      amount?: unknown;
      eventId?: unknown;
      quoteId?: unknown;
    };

    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || typeof eventId !== 'string' || !eventId) {
      res.status(400).json({ error: 'Datos de pago inválidos. Indica monto en MXN y evento válido.' });
      return;
    }

    res.status(501).json({
      gatewayConfigured: false,
      quoteId: typeof quoteId === 'string' ? quoteId : null,
      error: 'Los cobros en línea permanecen deshabilitados hasta completar y probar la integración real de Mercado Pago, sus webhooks firmados y la conciliación de estados. No se ha realizado ningún cargo.',
    });
  });

  // FESTIVA IA: Conversational assistant grounded in user's real event & marketplace context
  app.post('/api/ai/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'FESTIVA IA requiere configurar la clave GEMINI_API_KEY en el entorno del servidor.',
      });
      return;
    }

    const { message, history, eventContext, providersContext } = req.body as {
      message?: unknown;
      history?: Array<{ role?: string; text?: string }>;
      eventContext?: Record<string, unknown> | null;
      providersContext?: Array<Record<string, unknown>>;
    };

    if (typeof message !== 'string' || message.trim().length === 0 || message.length > 2000) {
      res.status(400).json({ error: 'Escribe una consulta válida de hasta 2,000 caracteres.' });
      return;
    }

    const systemInstruction = `Eres FESTIVA IA, el asistente experto en organización de eventos de la plataforma FESTIVA en Acámbaro, Guanajuato y todo México.
Tu misión es ayudar al usuario con respuestas prácticas, elegantes, realistas y en español de México, usando pesos mexicanos (MXN).
Reglas estrictas:
1. Utiliza únicamente los datos reales del evento y proveedores proporcionados en el contexto. Si no hay proveedores reales aprobados en la categoría solicitada, dilo con honestidad y sugiere criterios para elegir uno o registrarlo, nunca inventes nombres comerciales falsos como si fueran negocios reales verificados.
2. Cuando calcules comida y bebida, da cantidades concretas según el número de invitados.
3. Cuando distribuyas presupuestos o des alternativas económicas, usa cifras claras en MXN.
4. Responde de forma estructurada, breve y accionable (viñetas claras, sin rodeos técnicos).

CONTEXTO DEL EVENTO ACTUAL DEL USUARIO:
${eventContext ? JSON.stringify(eventContext) : 'El usuario aún no ha seleccionado un evento específico.'}

PROVEEDORES DISPONIBLES EN LA PLATAFORMA:
${Array.isArray(providersContext) && providersContext.length > 0 ? JSON.stringify(providersContext.slice(0, 20)) : 'Actualmente no hay proveedores reales aprobados en esta consulta.'}`;

    const sanitizedHistory = Array.isArray(history)
      ? history
          .slice(-8)
          .filter((h) => (h.role === 'user' || h.role === 'model') && typeof h.text === 'string' && h.text.trim().length > 0)
          .map((h) => ({
            role: h.role === 'user' ? 'user' : 'model',
            parts: [{ text: String(h.text).slice(0, 1500) }],
          }))
      : [];

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          ...sanitizedHistory,
          { role: 'user', parts: [{ text: message.trim() }] },
        ],
        config: {
          systemInstruction,
        },
      });

      res.json({ reply: response.text || 'No se recibió respuesta del asistente.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al consultar FESTIVA IA';
      res.status(502).json({ error: `Error de FESTIVA IA: ${msg}` });
    }
  });

  // FESTIVA IA: Generate actionable structured plan (tasks, timeline, budget breakdown, catering portions)
  app.post('/api/ai/plan', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'FESTIVA IA requiere configurar GEMINI_API_KEY en el servidor.',
      });
      return;
    }

    const { eventContext, providersContext } = req.body as {
      eventContext?: Record<string, unknown>;
      providersContext?: Array<Record<string, unknown>>;
    };

    if (!eventContext || typeof eventContext !== 'object') {
      res.status(400).json({ error: 'Selecciona un evento válido para generar su plan inteligente.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Genera un plan integral de organización en español (México, MXN) para este evento real:
${JSON.stringify(eventContext)}
Proveedores reales disponibles: ${JSON.stringify((providersContext || []).slice(0, 15))}`,
        config: {
          systemInstruction:
            'Eres FESTIVA IA. Devuelve un plan JSON accionable adaptado a Acámbaro/Guanajuato y México, en MXN, con tareas concretas, cronograma del día, distribución realista del presupuesto, cálculo de alimentos/bebidas, concepto decorativo y texto sugerido para invitación.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              decorConcept: { type: Type.STRING },
              invitationCopy: { type: Type.STRING },
              cateringEstimate: {
                type: Type.OBJECT,
                properties: {
                  mainCoursePortions: { type: Type.INTEGER },
                  drinksLiters: { type: Type.INTEGER },
                  iceKg: { type: Type.INTEGER },
                  cakeServings: { type: Type.INTEGER },
                  notes: { type: Type.STRING },
                },
                required: ['mainCoursePortions', 'drinksLiters', 'iceKg', 'cakeServings', 'notes'],
              },
              budgetBreakdown: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    suggestedAmount: { type: Type.NUMBER },
                    economyTip: { type: Type.STRING },
                  },
                  required: ['category', 'suggestedAmount', 'economyTip'],
                },
              },
              tasks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    phase: { type: Type.STRING },
                    timeSlot: { type: Type.STRING },
                    priority: { type: Type.STRING },
                  },
                  required: ['title', 'phase', 'priority'],
                },
              },
            },
            required: ['summary', 'decorConcept', 'invitationCopy', 'cateringEstimate', 'budgetBreakdown', 'tasks'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({ plan: parsed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo generar el plan';
      res.status(502).json({ error: `Error al generar plan inteligente: ${msg}` });
    }
  });

  // --- FESTIVA DIGITAL CONTRACTS MODULE (Cryptographic Seal, SHA-256, Split Rules & PDF) ---

  function isParticipantOrAdmin(user: DecodedIdToken | undefined, clientId: string, providerOwnerId: string): boolean {
    if (!user || user.email_verified !== true) return false;
    const isCallerAdmin = user.admin === true || user.super_admin === true;
    return isCallerAdmin || user.uid === clientId || user.uid === providerOwnerId;
  }

  // 1. Prepare canonical contract / new version with unique folio, 10% commission, server timestamp, SHA-256 & HMAC seal
  app.post('/api/contracts/prepare', requireAuth, requireContractSealConfig, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Partial<CanonicalContractInput> & { folio?: string; versionNumber?: number };
    const clientId = String(body.clientId || '').trim();
    const providerOwnerId = String(body.providerOwnerId || '').trim();

    if (!isParticipantOrAdmin(req.user, clientId, providerOwnerId)) {
      res.status(403).json({ error: 'Solo las partes participantes con correo verificado pueden generar o modificar este contrato.' });
      return;
    }

    if (!body.quoteId || !body.eventId || !body.providerId || !body.clientName || !body.providerBusinessName || !body.eventName || !body.eventDate || !body.eventLocation) {
      res.status(400).json({ error: 'Faltan datos obligatorios para generar el contrato digital.' });
      return;
    }

    const versionNumber = Math.max(1, Math.min(100, Math.round(Number(body.versionNumber) || 1)));
    const folio = body.folio && body.folio.trim().length >= 8 ? body.folio.trim().slice(0, 40) : generateUniqueFolio();
    const generatedAtIso = new Date().toISOString();
    const financials = computeContractFinancials(Number(body.totalAmount) || 0, Number(body.depositAmount) || 0);

    const cancellationPolicySummary =
      typeof body.cancellationPolicySummary === 'string' && body.cancellationPolicySummary.trim().length >= 10
        ? body.cancellationPolicySummary.trim().slice(0, 2500)
        : ACTIVE_CANCELLATION_POLICY_SUMMARY;

    const termsAndObligations =
      typeof body.termsAndObligations === 'string' && body.termsAndObligations.trim().length >= 10
        ? body.termsAndObligations.trim().slice(0, 4000)
        : DEFAULT_TERMS_AND_OBLIGATIONS;

    const legalNotice = MEXICAN_LEGAL_COMPLIANCE_NOTICE;

    const canonicalInput: CanonicalContractInput = {
      folio,
      quoteId: String(body.quoteId).trim().slice(0, 128),
      eventId: String(body.eventId).trim().slice(0, 128),
      versionNumber,
      generatedAtIso,
      clientId,
      clientName: String(body.clientName).trim().slice(0, 120),
      clientEmail: String(body.clientEmail || '').trim().slice(0, 160),
      clientPhone: String(body.clientPhone || '').trim().slice(0, 30),
      providerId: String(body.providerId).trim().slice(0, 128),
      providerOwnerId,
      providerBusinessName: String(body.providerBusinessName).trim().slice(0, 140),
      providerEmail: String(body.providerEmail || '').trim().slice(0, 160),
      providerPhone: String(body.providerPhone || '').trim().slice(0, 30),
      providerCity: String(body.providerCity || 'Acámbaro, Guanajuato').trim().slice(0, 100),
      serviceCategory: String(body.serviceCategory || 'Servicio para eventos').trim().slice(0, 80),
      serviceDescription: String(body.serviceDescription || 'Prestación de servicios conforme a cotización confirmada.').trim().slice(0, 2500),
      eventName: String(body.eventName).trim().slice(0, 160),
      eventDate: String(body.eventDate).trim().slice(0, 30),
      eventTime: String(body.eventTime || '').trim().slice(0, 20),
      eventLocation: String(body.eventLocation).trim().slice(0, 200),
      totalAmount: financials.totalAmount,
      depositAmount: financials.depositAmount,
      balanceAmount: financials.balanceAmount,
      commissionRate: FESTIVA_COMMISSION_RATE,
      commissionAmount: financials.commissionAmount,
      cancellationPolicySummary,
      termsAndObligations,
      legalNotice,
      advancedSignatureOption: String(body.advancedSignatureOption || '').trim().slice(0, 200),
    };

    const canonicalText = buildCanonicalContractText(canonicalInput);
    const documentSha256 = sha256Hex(canonicalText);
    const integritySeal = signContractHmac('CONTRACT_DOC', `${folio}|v${versionNumber}|${documentSha256}|${generatedAtIso}`);

    res.json({
      folio,
      versionNumber,
      generatedAtIso,
      ...financials,
      cancellationPolicySummary,
      termsAndObligations,
      legalNotice,
      canonicalText,
      documentSha256,
      integritySeal,
    });
  });

  // 2. Verify electronic acceptance (identity, unchecked-by-default ack, SHA-256 match, server UTC time & evidence seal)
  app.post('/api/contracts/verify-acceptance', requireAuth, requireContractSealConfig, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      contractId?: string;
      versionNumber?: number;
      clientId?: string;
      providerOwnerId?: string;
      partyRole?: 'client' | 'provider';
      checkboxConfirmed?: boolean;
      expressConsentConfirmed?: boolean;
      canonicalText?: string;
      expectedSha256?: string;
    };

    const user = req.user;
    if (!user || user.email_verified !== true) {
      res.status(403).json({ error: 'Debes confirmar tu correo electrónico antes de firmar un contrato.' });
      return;
    }

    if (body.partyRole !== 'client' && body.partyRole !== 'provider') {
      res.status(400).json({ error: 'Rol de parte firmante inválido.' });
      return;
    }

    const expectedUid = body.partyRole === 'client' ? body.clientId : body.providerOwnerId;
    if (!expectedUid || user.uid !== expectedUid) {
      res.status(403).json({ error: 'Tu usuario autenticado no corresponde a la parte autorizada para esta aceptación.' });
      return;
    }

    if (body.checkboxConfirmed !== true || body.expressConsentConfirmed !== true) {
      res.status(400).json({ error: 'Debes marcar la casilla de aceptación y confirmar expresamente tu consentimiento.' });
      return;
    }

    if (typeof body.canonicalText !== 'string' || typeof body.expectedSha256 !== 'string' || body.expectedSha256.length !== 64) {
      res.status(400).json({ error: 'Documento o huella SHA-256 inválida.' });
      return;
    }

    const computedSha256 = sha256Hex(body.canonicalText);
    if (computedSha256 !== body.expectedSha256) {
      res.status(409).json({
        error: 'El documento ha cambiado o su huella SHA-256 no coincide con la versión vigente. Recarga el contrato antes de aceptar.',
        computedSha256,
        expectedSha256: body.expectedSha256,
      });
      return;
    }

    const acceptedAtIso = new Date().toISOString();
    const versionNumber = Number(body.versionNumber) || 1;
    const contractId = String(body.contractId || '');
    const evidenceSeal = signContractHmac(
      'ACCEPTANCE',
      `${contractId}|v${versionNumber}|${body.partyRole}|${user.uid}|${computedSha256}|${acceptedAtIso}`
    );

    res.json({
      verified: true,
      acceptedByUid: user.uid,
      acceptedByEmail: user.email || '',
      documentSha256: computedSha256,
      acceptedAtIso,
      evidenceSeal,
    });
  });

  // 3. Server-side deterministic 7% platform share on retained cancellation penalties
  app.post('/api/contracts/calculate-cancellation', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      clientId?: string;
      providerOwnerId?: string;
      totalAmount?: number;
      amountCovered?: number;
      eventDate?: string;
      cancelledByRole?: 'client' | 'provider' | 'admin';
      mutualForceMajeure?: boolean;
    };

    if (!isParticipantOrAdmin(req.user, String(body.clientId || ''), String(body.providerOwnerId || ''))) {
      res.status(403).json({ error: 'No autorizado para calcular la cancelación de este contrato.' });
      return;
    }

    const role = body.cancelledByRole === 'provider' ? 'provider' : body.cancelledByRole === 'admin' ? 'admin' : 'client';
    const split = calculateCancellationSplit({
      totalAmount: Number(body.totalAmount) || 0,
      amountCovered: Number(body.amountCovered) || 0,
      eventDate: String(body.eventDate || ''),
      cancelledByRole: role,
      mutualForceMajeure: Boolean(body.mutualForceMajeure),
    });

    res.json({ split });
  });

  // 4. Verify SHA-256 integrity of a stored contract version
  app.post('/api/contracts/verify-integrity', requireAuth, requireContractSealConfig, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      contract?: Partial<ContractRecord>;
      version?: Partial<ContractVersion>;
    };
    const c = body.contract;
    const v = body.version;

    if (!c || !v || !c.clientId || !c.providerOwnerId) {
      res.status(400).json({ error: 'Datos incompletos para verificar integridad.' });
      return;
    }

    if (!isParticipantOrAdmin(req.user, c.clientId, c.providerOwnerId)) {
      res.status(403).json({ error: 'No tienes permiso para verificar este contrato.' });
      return;
    }

    const reconstructed = buildCanonicalContractText({
      folio: String(v.folio || c.folio || ''),
      quoteId: String(c.quoteId || ''),
      eventId: String(c.eventId || ''),
      versionNumber: Number(v.versionNumber || c.currentVersion || 1),
      generatedAtIso: String(v.generatedAtIso || c.generatedAtIso || ''),
      clientId: String(c.clientId),
      clientName: String(c.clientName || ''),
      clientEmail: c.clientEmail,
      clientPhone: c.clientPhone,
      providerId: String(c.providerId || ''),
      providerOwnerId: String(c.providerOwnerId),
      providerBusinessName: String(c.providerBusinessName || ''),
      providerEmail: c.providerEmail,
      providerPhone: c.providerPhone,
      providerCity: c.providerCity,
      serviceCategory: String(c.serviceCategory || ''),
      serviceDescription: String(v.serviceDescription ?? c.serviceDescription ?? ''),
      eventName: String(c.eventName || ''),
      eventDate: String(v.eventDate ?? c.eventDate ?? ''),
      eventTime: v.eventTime ?? c.eventTime,
      eventLocation: String(v.eventLocation ?? c.eventLocation ?? ''),
      totalAmount: Number(v.totalAmount ?? c.totalAmount ?? 0),
      depositAmount: Number(v.depositAmount ?? c.depositAmount ?? 0),
      balanceAmount: Number(v.balanceAmount ?? c.balanceAmount ?? 0),
      commissionRate: Number(v.commissionRate ?? c.commissionRate ?? FESTIVA_COMMISSION_RATE),
      commissionAmount: Number(v.commissionAmount ?? c.commissionAmount ?? 0),
      cancellationPolicySummary: String(v.cancellationPolicySummary ?? c.cancellationPolicySummary ?? ''),
      termsAndObligations: String(v.termsAndObligations ?? c.termsAndObligations ?? ''),
      legalNotice: String(c.legalNotice || MEXICAN_LEGAL_COMPLIANCE_NOTICE),
      advancedSignatureOption: v.advancedSignatureOption ?? c.advancedSignatureOption,
    });

    const computedFromFieldsSha256 = sha256Hex(reconstructed);
    const computedFromStoredTextSha256 = typeof v.canonicalText === 'string' ? sha256Hex(v.canonicalText) : computedFromFieldsSha256;
    const storedSha256 = String(v.documentSha256 || c.currentSha256 || '');
    const valid =
      storedSha256.length === 64 &&
      computedFromFieldsSha256 === storedSha256 &&
      computedFromStoredTextSha256 === storedSha256;

    const expectedSeal = signContractHmac(
      'CONTRACT_DOC',
      `${v.folio || c.folio}|v${v.versionNumber || c.currentVersion}|${storedSha256}|${v.generatedAtIso || c.generatedAtIso}`
    );

    res.json({
      valid,
      storedSha256,
      computedFromFieldsSha256,
      computedFromStoredTextSha256,
      sealMatchesCurrentKey: expectedSeal === (v.integritySeal || c.integritySeal),
      verifiedAtIso: new Date().toISOString(),
    });
  });

  // 5. Generate & stream genuine legal PDF for authorized participants
  app.post('/api/contracts/pdf', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      contract?: ContractRecord;
      version?: ContractVersion | null;
      acceptances?: ContractAcceptance[];
    };

    const contract = body.contract;
    const version = body.version || null;
    const acceptances = Array.isArray(body.acceptances) ? body.acceptances : [];

    if (!contract || !contract.folio || !contract.clientId || !contract.providerOwnerId) {
      res.status(400).json({ error: 'Contrato inválido para generar PDF.' });
      return;
    }

    if (!isParticipantOrAdmin(req.user, contract.clientId, contract.providerOwnerId)) {
      res.status(403).json({ error: 'Acceso denegado: este contrato es privado para sus partes participantes.' });
      return;
    }

    const versionNumber = version?.versionNumber ?? contract.currentVersion;
    const sha256 = version?.documentSha256 ?? contract.currentSha256;
    const generatedIso = version?.generatedAtIso ?? contract.generatedAtIso;
    const totalAmount = version?.totalAmount ?? contract.totalAmount;
    const depositAmount = version?.depositAmount ?? contract.depositAmount;
    const balanceAmount = version?.balanceAmount ?? contract.balanceAmount;
    const commissionAmount = version?.commissionAmount ?? contract.commissionAmount;
    const serviceDescription = version?.serviceDescription ?? contract.serviceDescription;
    const eventDate = version?.eventDate ?? contract.eventDate;
    const eventTime = version?.eventTime ?? contract.eventTime;
    const eventLocation = version?.eventLocation ?? contract.eventLocation;
    const cancellationPolicySummary = version?.cancellationPolicySummary ?? contract.cancellationPolicySummary;
    const termsAndObligations = version?.termsAndObligations ?? contract.termsAndObligations;

    const safeFilename = `FESTIVA-Contrato-${contract.folio.replace(/[^a-zA-Z0-9_-]/g, '')}-v${versionNumber}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('Cache-Control', 'no-store');

    const doc = new PDFDocument({ size: 'LETTER', margin: 50, info: {
      Title: `Contrato Digital FESTIVA ${contract.folio} v${versionNumber}`,
      Author: 'FESTIVA México',
      Subject: `Contratación ${contract.serviceCategory} - ${contract.eventName}`,
    } });

    doc.pipe(res);

    // Header band
    doc.rect(0, 0, doc.page.width, 76).fill('#0B0B0D');
    doc.fillColor('#E50078').fontSize(10).font('Helvetica-Bold').text('FESTIVA · CONTRATO DIGITAL INDIVIDUAL', 50, 20);
    doc.fillColor('#FFFFFF').fontSize(16).font('Helvetica-Bold').text(`Folio: ${contract.folio}   |   Versión v${versionNumber}`, 50, 36);
    doc.fillColor('#D9DADF').fontSize(8.5).font('Helvetica').text(
      `Estado: ${CONTRACT_STATUS_LABELS[contract.status] || contract.status}   ·   ID Contratación: ${contract.quoteId}   ·   Generado (UTC): ${generatedIso}`,
      50,
      58
    );

    doc.moveDown(3);
    doc.y = 94;

    const sectionTitle = (title: string) => {
      if (doc.y > 680) doc.addPage();
      doc.moveDown(0.5);
      doc.fillColor('#E50078').fontSize(9.5).font('Helvetica-Bold').text(title.toUpperCase());
      doc.moveTo(50, doc.y + 2).lineTo(562, doc.y + 2).strokeColor('#D9DADF').lineWidth(0.75).stroke();
      doc.moveDown(0.45);
      doc.fillColor('#0B0B0D').font('Helvetica').fontSize(9.5);
    };

    const row = (label: string, value: string) => {
      doc.font('Helvetica-Bold').fillColor('#374151').text(`${label}: `, { continued: true });
      doc.font('Helvetica').fillColor('#0B0B0D').text(value);
    };

    // 1. Parties
    sectionTitle('1. Identificación de las Partes');
    row('Cliente', `${contract.clientName} (UID: ${contract.clientId})`);
    row('Contacto Cliente', `${contract.clientEmail || 'No especificado'} · Tel: ${contract.clientPhone || 'No registrado'}`);
    doc.moveDown(0.25);
    row('Proveedor', `${contract.providerBusinessName} (Propietario UID: ${contract.providerOwnerId})`);
    row('Contacto Proveedor', `${contract.providerEmail || 'No especificado'} · Tel: ${contract.providerPhone || 'No registrado'} · ${contract.providerCity || 'Guanajuato, MX'}`);

    // 2. Service & Event
    sectionTitle('2. Evento y Servicio Contratado');
    row('Evento', `${contract.eventName} (ID: ${contract.eventId})`);
    row('Fecha y Horario', `${eventDate}${eventTime ? ` · ${eventTime} hrs` : ''}`);
    row('Ubicación', eventLocation);
    row('Categoría', contract.serviceCategory);
    doc.moveDown(0.2);
    doc.font('Helvetica-Bold').fillColor('#374151').text('Descripción del servicio:');
    doc.font('Helvetica').fillColor('#0B0B0D').text(serviceDescription, { align: 'left' });

    // 3. Financials
    sectionTitle('3. Condiciones Económicas (MXN)');
    row('Precio total pactado', formatMoneyMXN(totalAmount));
    row('Anticipo requerido', formatMoneyMXN(depositAmount));
    row('Saldo restante', formatMoneyMXN(balanceAmount));
    row('Comisión comercial FESTIVA (10%)', `${formatMoneyMXN(commissionAmount)} (tasa fija 0.10)`);

    // 4. Obligations
    sectionTitle('4. Condiciones de Contratación, Obligaciones y Responsabilidades');
    doc.font('Helvetica').fontSize(9).fillColor('#0B0B0D').text(termsAndObligations, { lineGap: 2 });

    // 5. Cancellation Policy + Split Result if cancelled
    sectionTitle('5. Política de Cancelación Vigente y Modelo Dividido');
    doc.font('Helvetica').fontSize(9).fillColor('#0B0B0D').text(cancellationPolicySummary, { lineGap: 2 });

    if (contract.status === 'cancelled' && typeof contract.splitClientRefund === 'number') {
      doc.moveDown(0.4);
      doc.font('Helvetica-Bold').fillColor('#B91C1C').text('Liquidación Registrada por Cancelación:');
      doc.font('Helvetica').fillColor('#0B0B0D');
      row('Tramo aplicado', contract.splitPolicyTier || 'Política activa FESTIVA');
      row('Cancelado por', contract.cancelledByRole === 'provider' ? 'Proveedor' : contract.cancelledByRole === 'admin' ? 'Administración' : 'Cliente');
      row('Motivo', contract.cancellationReason || 'No especificado');
      row('Monto para Cliente (Reembolso)', formatMoneyMXN(contract.splitClientRefund || 0));
      row('Monto para Proveedor', formatMoneyMXN(contract.splitProviderPayout || 0));
      row('Monto para Plataforma FESTIVA (7% sobre cargo retenido)', formatMoneyMXN(contract.splitPlatformFee || 0));
    }

    // 6. Legal Notice
    sectionTitle('6. Marco Legal Aplicable en México y Formalidad');
    doc.font('Helvetica').fontSize(8.8).fillColor('#0B0B0D').text(contract.legalNotice || MEXICAN_LEGAL_COMPLIANCE_NOTICE, { lineGap: 2 });
    if (contract.advancedSignatureOption) {
      doc.moveDown(0.2);
      row('Referencia adicional (e.firma / FIEL / certificado)', contract.advancedSignatureOption);
    }

    // 7. Integrity & Electronic Acceptances
    sectionTitle('7. Integridad SHA-256 y Constancias de Aceptación Electrónica');
    doc.font('Courier').fontSize(8).fillColor('#0B0B0D').text(`SHA-256 del documento (v${versionNumber}): ${sha256}`);
    doc.font('Helvetica').fontSize(9).moveDown(0.35);

    const versionAcceptances = acceptances.filter((a) => a.versionNumber === versionNumber);
    if (versionAcceptances.length === 0) {
      doc.fillColor('#777982').text('Aún no se registran aceptaciones electrónicas para esta versión.');
    } else {
      for (const acc of versionAcceptances) {
        if (doc.y > 690) doc.addPage();
        doc.font('Helvetica-Bold').fillColor('#0B0B0D').text(
          `Aceptación ${acc.partyRole === 'client' ? 'del Cliente' : 'del Proveedor'} — ${acc.acceptedByName}`
        );
        doc.font('Helvetica').fontSize(8.5).fillColor('#374151').text(
          `UID: ${acc.acceptedByUid} · Correo: ${acc.acceptedByEmail} · Fecha/Hora UTC: ${acc.acceptedAtIso}`
        );
        doc.font('Courier').fontSize(7.5).fillColor('#374151').text(
          `Versión: v${acc.versionNumber} · SHA-256 aceptado: ${acc.documentSha256}`
        );
        if (acc.advancedSignatureRef) {
          doc.font('Helvetica').fontSize(8).text(`Referencia firma avanzada: ${acc.advancedSignatureRef}`);
        }
        doc.moveDown(0.35);
      }
    }

    doc.end();
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Ruta API no encontrada' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`FESTIVA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FESTIVA server:', err);
  process.exit(1);
});
