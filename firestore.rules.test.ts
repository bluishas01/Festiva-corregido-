/**
 * FESTIVA 1.0 - Firestore & Storage Security Rules Test Suite
 * Connected to @firebase/rules-unit-testing + Firebase Emulator Suite
 * Covers:
 * - Named Firestore database (`ai-studio-78e21015-ea3d-4bd8-be67-7cc1318b4dd1`)
 * - Commercial commission rate (10% / 0.10) across contracts & contractVersions
 * - Unified super_admin role policy vs ordinary organizer / provider accounts
 * - Dirty Dozen negative cases (DD-01 .. DD-22)
 * - Firebase Storage rules (target bucket, verified uploads, content-type & list denial)
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
  type TokenOptions,
} from '@firebase/rules-unit-testing';
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  collection,
  serverTimestamp,
  Timestamp,
  type Firestore,
} from 'firebase/firestore';
import { initializeApp as initializeAdminApp, getApps as getAdminApps, deleteApp as deleteAdminApp, type App as AdminApp } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore, type Firestore as AdminFirestore } from 'firebase-admin/firestore';

export interface DirtyPayloadCase {
  id: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list';
  expected: 'PERMISSION_DENIED';
  description: string;
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyPayloadCase[] = [
  {
    id: 'DD-01',
    collection: '/users/user_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Shadow field injection (isAdmin: true) on user profile',
    payload: { uid: 'user_1', displayName: 'Atacante', email: 'a@b.com', accountType: 'client', isAdmin: true },
  },
  {
    id: 'DD-02',
    collection: '/providers/prov_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Self-featuring or forging initial rating on provider creation',
    payload: { ownerId: 'user_1', businessName: 'Fake', approvalStatus: 'approved', isFeatured: true, ratingAvg: 5 },
  },
  {
    id: 'DD-03',
    collection: '/events/' + 'x'.repeat(135),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'ID poisoning exceeding 128 characters',
  },
  {
    id: 'DD-04',
    collection: '/events/non_existent/tasks/task_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Orphaned task creation for non-existent parent event',
  },
  {
    id: 'DD-05',
    collection: '/events/event_other/guests/guest_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Cross-owner guest injection into another user event',
  },
  {
    id: 'DD-06',
    collection: '/events/event_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Client-forged createdAt timestamp not equal to request.time',
  },
  {
    id: 'DD-07',
    collection: '/users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Blanket list query on PII users collection by non-admin',
  },
  {
    id: 'DD-08',
    collection: '/quotes/quote_rejected',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Terminal state override on rejected quote by non-admin',
  },
  {
    id: 'DD-09',
    collection: '/quotes/quote_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Client attempting to overwrite provider proposedAmount',
  },
  {
    id: 'DD-10',
    collection: '/providers/prov_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Provider owner attempting to overwrite ratingAvg or reviewCount',
  },
  {
    id: 'DD-11',
    collection: '/invitations/inv_1/rsvps',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Unauthenticated visitor attempting to scrape RSVP list',
  },
  {
    id: 'DD-12',
    collection: '/adminLogs/log_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Non-admin or unverified email attempting to write admin audit log',
  },
  {
    id: 'DD-13',
    collection: '/contracts/ct_other',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Unrelated authenticated user attempting to read private contract',
  },
  {
    id: 'DD-14',
    collection: '/contracts/ct_accepted_v1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Attempting to modify totalAmount or SHA-256 on same version after first acceptance',
  },
  {
    id: 'DD-15',
    collection: '/contractAcceptances/acc_forged',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Client attempting to forge provider electronic acceptance record',
  },
  {
    id: 'DD-16',
    collection: '/contractVersions/ver_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Attempting to mutate immutable contractVersions historical snapshot',
  },
  {
    id: 'DD-17',
    collection: '/contracts/ct_bad_fee',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Attempting to create contract with commissionRate different from 0.10',
  },
  {
    id: 'DD-18',
    collection: '/contractAcceptances/acc_unchecked',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Attempting acceptance without checkboxConfirmed: true or mismatched SHA-256',
  },
  {
    id: 'DD-19',
    collection: '/providers/prov_self',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Provider attempting to self-approve on creation (approvalStatus: approved)',
  },
  {
    id: 'DD-20',
    collection: '/providerListings/lst_unapproved',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Pending or suspended provider attempting to publish listing with status: published',
  },
  {
    id: 'DD-21',
    collection: '/providerListings/lst_other',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Client or rival provider attempting to modify another provider listing',
  },
  {
    id: 'DD-22',
    collection: '/providerListings/lst_pending',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Public visitor attempting to read pending, paused, or rejected listing',
  },
];

const PROJECT_ID = 'gen-lang-client-0700778393';
const DATABASE_ID = 'ai-studio-78e21015-ea3d-4bd8-be67-7cc1318b4dd1';
const TARGET_STORAGE_BUCKET = 'gen-lang-client-0700778393.firebasestorage.app';

function parseHostPort(envVal: string | undefined, fallbackHost: string, fallbackPort: number) {
  if (!envVal) return { host: fallbackHost, port: fallbackPort };
  const [host, portStr] = envVal.split(':');
  const port = Number(portStr);
  return {
    host: host || fallbackHost,
    port: Number.isInteger(port) && port > 0 ? port : fallbackPort,
  };
}

function sha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function fakeSeal(label: string): string {
  return crypto.createHash('sha256').update(label, 'utf8').digest('hex');
}

export function registerFirestoreRulesTestSuite() {
  const firestoreHostPort = parseHostPort(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1', 8080);
  const storageHostPort = parseHostPort(process.env.FIREBASE_STORAGE_EMULATOR_HOST, '127.0.0.1', 9199);

  let testEnv: RulesTestEnvironment;
  let adminApp: AdminApp;
  let adminNamedDb: AdminFirestore;
  const openApps: FirebaseApp[] = [];

  function openNamedClientDb(uid: string | null, tokenOptions?: TokenOptions): Firestore {
    const app = initializeApp(
      { projectId: PROJECT_ID },
      `festiva-test-${uid || 'anon'}-${Date.now()}-${Math.random()}`
    );
    openApps.push(app);
    const db = getFirestore(app, DATABASE_ID);
    if (uid) {
      connectFirestoreEmulator(db, firestoreHostPort.host, firestoreHostPort.port, {
        mockUserToken: {
          user_id: uid,
          sub: uid,
          email: `${uid}@festiva.test`,
          email_verified: true,
          ...tokenOptions,
        },
      });
    } else {
      connectFirestoreEmulator(db, firestoreHostPort.host, firestoreHostPort.port);
    }
    return db;
  }

  async function clearNamedDatabase() {
    const url = `http://${firestoreHostPort.host}:${firestoreHostPort.port}/emulator/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents`;
    const res = await fetch(url, { method: 'DELETE' });
    assert.ok(res.ok, `Expected named DB cleanup 2xx, got ${res.status}`);
  }

  async function seedNamedDoc(collectionPath: string, docId: string, data: Record<string, unknown>) {
    await adminNamedDb.collection(collectionPath).doc(docId).set(data);
  }

  describe('FESTIVA Security Rules Suite (Emulator + Named DB + Storage)', () => {
    before(async () => {
      process.env.FIRESTORE_EMULATOR_HOST = `${firestoreHostPort.host}:${firestoreHostPort.port}`;
      process.env.FIREBASE_STORAGE_EMULATOR_HOST = `${storageHostPort.host}:${storageHostPort.port}`;

      const firestoreRules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
      const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');

      testEnv = await initializeTestEnvironment({
        projectId: PROJECT_ID,
        firestore: {
          host: firestoreHostPort.host,
          port: firestoreHostPort.port,
          rules: firestoreRules,
        },
        storage: {
          host: storageHostPort.host,
          port: storageHostPort.port,
          rules: storageRules,
        },
      });

      adminApp = getAdminApps().length
        ? getAdminApps()[0]
        : initializeAdminApp({ projectId: PROJECT_ID }, 'festiva-rules-seed-admin');
      adminNamedDb = getAdminFirestore(adminApp, DATABASE_ID);
    });

    beforeEach(async () => {
      await clearNamedDatabase();
      await testEnv.clearFirestore();
      await testEnv.clearStorage();
    });

    after(async () => {
      await Promise.all(openApps.splice(0).map((app) => deleteApp(app).catch(() => {})));
      if (testEnv) {
        await testEnv.cleanup();
      }
      if (adminApp) {
        await deleteAdminApp(adminApp).catch(() => {});
      }
    });

    it('supports named database connection check and verified user profile CRUD while blocking DD-01 & DD-07', async () => {
      const anonDb = openNamedClientDb(null);
      await assertSucceeds(getDoc(doc(anonDb, 'test/connection')));

      const orgDb = openNamedClientDb('org_1', { email: 'org1@festiva.mx', email_verified: true });
      await assertSucceeds(
        setDoc(doc(orgDb, 'users/org_1'), {
          uid: 'org_1',
          displayName: 'Organizador Uno',
          email: 'org1@festiva.mx',
          accountType: 'client',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // DD-01: Shadow field injection (isAdmin: true) rejected
      await assertFails(
        setDoc(doc(orgDb, 'users/org_1_shadow'), {
          uid: 'org_1_shadow',
          displayName: 'Atacante',
          email: 'org1@festiva.mx',
          accountType: 'client',
          isAdmin: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // DD-07: Blanket list on /users denied to non-admin
      await assertFails(getDocs(collection(orgDb, 'users')));
    });

    it('enforces single super_admin policy and rejects organizers, providers, unverified emails, and legacy claims', async () => {
      await seedNamedDoc('providers', 'prov_pending', {
        ownerId: 'prov_user_1',
        businessName: 'Banquetes Sol',
        categoryId: 'banquetes',
        description: 'Servicio integral de banquetes en Guanajuato.',
        city: 'Acámbaro',
        state: 'Guanajuato',
        priceFrom: 15000,
        currency: 'MXN',
        approvalStatus: 'pending',
        isFeatured: false,
        isDemo: false,
        ratingAvg: 0,
        reviewCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const superAdminDb = openNamedClientDb('super_1', {
        email: 'admin@festiva.mx',
        email_verified: true,
        super_admin: true,
      });
      const organizerDb = openNamedClientDb('org_1', {
        email: 'org@festiva.mx',
        email_verified: true,
      });
      const providerDb = openNamedClientDb('prov_user_1', {
        email: 'prov@festiva.mx',
        email_verified: true,
      });
      const unverifiedSuperDb = openNamedClientDb('unverified_super', {
        email: 'lift884@gmail.com',
        email_verified: false,
        super_admin: true,
      });
      const legacyAdminClaimDb = openNamedClientDb('legacy_admin', {
        email: 'legacy@festiva.mx',
        email_verified: true,
        admin: true,
      });

      // Positive: verified super_admin can list users, manage categories, approve providers, and write adminLogs
      await assertSucceeds(getDocs(collection(superAdminDb, 'users')));
      await assertSucceeds(
        setDoc(doc(superAdminDb, 'categories/banquetes'), {
          slug: 'banquetes',
          name: 'Banquetes',
          active: true,
          order: 1,
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(superAdminDb, 'providers/prov_pending'), {
          approvalStatus: 'approved',
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        setDoc(doc(superAdminDb, 'adminLogs/log_ok'), {
          adminUid: 'super_1',
          adminEmail: 'admin@festiva.mx',
          action: 'PROVIDER_APPROVED',
          targetPath: 'providers/prov_pending',
          details: 'Aprobación verificada en pruebas',
          createdAt: serverTimestamp(),
        })
      );

      // Negative: organizer, provider, unverified email, and legacy claim cannot perform admin actions (DD-12)
      for (const unauthorizedDb of [organizerDb, providerDb, unverifiedSuperDb, legacyAdminClaimDb]) {
        await assertFails(getDocs(collection(unauthorizedDb, 'users')));
        await assertFails(getDocs(collection(unauthorizedDb, 'admins')));
        await assertFails(
          setDoc(doc(unauthorizedDb, 'categories/illegal'), {
            slug: 'illegal',
            name: 'Ilegal',
            active: true,
            order: 2,
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          setDoc(doc(unauthorizedDb, 'adminLogs/log_forbidden'), {
            adminUid: 'attacker',
            adminEmail: 'attacker@festiva.mx',
            action: 'ADMIN_BYPASS',
            createdAt: serverTimestamp(),
          })
        );
      }
    });

    it('enforces 10% (0.10) commission rate and full contract lifecycle (create, amend, accept) on named DB while rejecting DD-13..DD-18', async () => {
      const now = new Date();
      await seedNamedDoc('quotes', 'quote_1', {
        eventId: 'ev_1',
        eventName: 'Boda Demo',
        clientId: 'client_1',
        clientName: 'Ana López',
        providerId: 'prov_1',
        providerOwnerId: 'prov_owner_1',
        providerName: 'Banquetes Sol',
        requestNotes: 'Banquete 120 invitados',
        proposedAmount: 10000,
        depositRequired: 3000,
        status: 'hired',
        createdAt: now,
        updatedAt: now,
      });

      const clientDb = openNamedClientDb('client_1', { email: 'client1@festiva.mx', email_verified: true });
      const providerDb = openNamedClientDb('prov_owner_1', { email: 'prov1@festiva.mx', email_verified: true });
      const outsiderDb = openNamedClientDb('outsider_1', { email: 'other@festiva.mx', email_verified: true });

      const v1Text = 'CONTRATO CANONICO V1 PARA PRUEBAS DE EMULADOR CON COMISION DEL 10% (0.10) Y HUELLA SHA-256.';
      const v1Sha = sha256Hex(v1Text);

      const baseContractPayload = {
        folio: 'FST-2026-TEST01',
        quoteId: 'quote_1',
        eventId: 'ev_1',
        clientId: 'client_1',
        clientName: 'Ana López',
        providerId: 'prov_1',
        providerOwnerId: 'prov_owner_1',
        providerBusinessName: 'Banquetes Sol',
        serviceCategory: 'banquetes',
        serviceDescription: 'Banquete completo para 120 personas en jardín.',
        eventName: 'Boda Demo',
        eventDate: '2027-06-15',
        eventLocation: 'Acámbaro, Guanajuato',
        totalAmount: 10000,
        depositAmount: 3000,
        balanceAmount: 7000,
        currency: 'MXN',
        commissionRate: 0.10,
        commissionAmount: 1000,
        cancellationPolicySummary: 'Política activa FESTIVA del 10% sobre cargos retenidos.',
        termsAndObligations: 'Obligaciones generales de prestación de servicio.',
        legalNotice: 'Aviso legal aplicable en México conforme al Código de Comercio.',
        currentVersion: 1,
        currentVersionId: 'ver_1',
        currentSha256: v1Sha,
        integritySeal: fakeSeal('v1'),
        status: 'pending_provider',
        clientAcceptedVersion: 0,
        providerAcceptedVersion: 0,
        generatedAtIso: '2026-12-05T14:00:00.000Z',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      // DD-17: Reject creating contract with commissionRate != 0.10 (e.g. 0.07)
      await assertFails(
        setDoc(doc(clientDb, 'contracts/ct_bad_fee'), {
          ...baseContractPayload,
          commissionRate: 0.07,
          commissionAmount: 700,
        })
      );

      // Positive: Create contract with commissionRate == 0.10
      await assertSucceeds(setDoc(doc(clientDb, 'contracts/ct_1'), baseContractPayload));

      // Negative: Reject contractVersions creation with 0.07
      await assertFails(
        setDoc(doc(clientDb, 'contractVersions/ver_bad_fee'), {
          contractId: 'ct_1',
          folio: 'FST-2026-TEST01',
          versionNumber: 1,
          clientId: 'client_1',
          providerOwnerId: 'prov_owner_1',
          createdByUid: 'client_1',
          createdByRole: 'client',
          changeSummary: 'Emisión inicial v1',
          canonicalText: v1Text,
          documentSha256: v1Sha,
          integritySeal: fakeSeal('ver_bad'),
          totalAmount: 10000,
          depositAmount: 3000,
          balanceAmount: 7000,
          commissionRate: 0.07,
          commissionAmount: 700,
          serviceDescription: 'Banquete completo para 120 personas en jardín.',
          eventDate: '2027-06-15',
          eventLocation: 'Acámbaro, Guanajuato',
          cancellationPolicySummary: 'Política activa FESTIVA del 10% sobre cargos retenidos.',
          termsAndObligations: 'Obligaciones generales de prestación de servicio.',
          generatedAtIso: '2026-12-05T14:00:00.000Z',
          createdAt: serverTimestamp(),
        })
      );

      // Positive: Create contractVersions v1 with commissionRate == 0.10
      await assertSucceeds(
        setDoc(doc(clientDb, 'contractVersions/ver_1'), {
          contractId: 'ct_1',
          folio: 'FST-2026-TEST01',
          versionNumber: 1,
          clientId: 'client_1',
          providerOwnerId: 'prov_owner_1',
          createdByUid: 'client_1',
          createdByRole: 'client',
          changeSummary: 'Emisión inicial v1',
          canonicalText: v1Text,
          documentSha256: v1Sha,
          integritySeal: fakeSeal('ver_1'),
          totalAmount: 10000,
          depositAmount: 3000,
          balanceAmount: 7000,
          commissionRate: 0.10,
          commissionAmount: 1000,
          serviceDescription: 'Banquete completo para 120 personas en jardín.',
          eventDate: '2027-06-15',
          eventLocation: 'Acámbaro, Guanajuato',
          cancellationPolicySummary: 'Política activa FESTIVA del 10% sobre cargos retenidos.',
          termsAndObligations: 'Obligaciones generales de prestación de servicio.',
          generatedAtIso: '2026-12-05T14:00:00.000Z',
          createdAt: serverTimestamp(),
        })
      );

      // DD-13: Outsider cannot read private contract
      await assertFails(getDoc(doc(outsiderDb, 'contracts/ct_1')));

      // DD-15: Client cannot forge provider acceptance
      await assertFails(
        setDoc(doc(clientDb, 'contractAcceptances/acc_forged'), {
          contractId: 'ct_1',
          versionId: 'ver_1',
          versionNumber: 1,
          clientId: 'client_1',
          providerOwnerId: 'prov_owner_1',
          partyRole: 'provider',
          acceptedByUid: 'client_1',
          acceptedByName: 'Ana López',
          acceptedByEmail: 'client1@festiva.mx',
          checkboxConfirmed: true,
          expressConsentConfirmed: true,
          documentSha256: v1Sha,
          evidenceSeal: fakeSeal('forged'),
          acceptedAtIso: '2026-12-05T14:05:00.000Z',
          acceptedAt: serverTimestamp(),
        })
      );

      // DD-18: Reject unchecked acceptance or mismatched SHA-256
      await assertFails(
        setDoc(doc(clientDb, 'contractAcceptances/acc_unchecked'), {
          contractId: 'ct_1',
          versionId: 'ver_1',
          versionNumber: 1,
          clientId: 'client_1',
          providerOwnerId: 'prov_owner_1',
          partyRole: 'client',
          acceptedByUid: 'client_1',
          acceptedByName: 'Ana López',
          acceptedByEmail: 'client1@festiva.mx',
          checkboxConfirmed: false,
          expressConsentConfirmed: true,
          documentSha256: v1Sha,
          evidenceSeal: fakeSeal('unchecked'),
          acceptedAtIso: '2026-12-05T14:05:00.000Z',
          acceptedAt: serverTimestamp(),
        })
      );

      // Positive: Client accepts v1
      await assertSucceeds(
        setDoc(doc(clientDb, 'contractAcceptances/acc_client_v1'), {
          contractId: 'ct_1',
          versionId: 'ver_1',
          versionNumber: 1,
          clientId: 'client_1',
          providerOwnerId: 'prov_owner_1',
          partyRole: 'client',
          acceptedByUid: 'client_1',
          acceptedByName: 'Ana López',
          acceptedByEmail: 'client1@festiva.mx',
          checkboxConfirmed: true,
          expressConsentConfirmed: true,
          documentSha256: v1Sha,
          evidenceSeal: fakeSeal('acc_client_v1'),
          acceptedAtIso: '2026-12-05T14:05:00.000Z',
          acceptedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(clientDb, 'contracts/ct_1'), {
          clientAcceptedVersion: 1,
          clientAcceptedAtIso: '2026-12-05T14:05:00.000Z',
          status: 'pending_provider',
          updatedAt: serverTimestamp(),
        })
      );

      // DD-14: Cannot mutate totalAmount on same version after first acceptance
      await assertFails(
        updateDoc(doc(clientDb, 'contracts/ct_1'), {
          totalAmount: 5000,
          updatedAt: serverTimestamp(),
        })
      );

      // DD-16: Historical snapshots and acceptances are immutable
      await assertFails(updateDoc(doc(clientDb, 'contractVersions/ver_1'), { changeSummary: 'Manipulado' }));
      await assertFails(deleteDoc(doc(clientDb, 'contractAcceptances/acc_client_v1')));

      // Positive: Amend to v2 (resets acceptances), then both client & provider accept -> formalized
      const v2Text = 'CONTRATO CANONICO V2 ENMENDADO CON COMISION DEL 10% (0.10) Y NUEVA HUELLA SHA-256.';
      const v2Sha = sha256Hex(v2Text);

      await assertSucceeds(
        updateDoc(doc(providerDb, 'contracts/ct_1'), {
          totalAmount: 12000,
          depositAmount: 4000,
          balanceAmount: 8000,
          commissionAmount: 1200,
          currentVersion: 2,
          currentVersionId: 'ver_2',
          currentSha256: v2Sha,
          integritySeal: fakeSeal('v2'),
          status: 'modified',
          clientAcceptedVersion: 0,
          providerAcceptedVersion: 0,
          clientAcceptedAtIso: '',
          providerAcceptedAtIso: '',
          formalizedAtIso: '',
          generatedAtIso: '2026-12-05T14:10:00.000Z',
          updatedAt: serverTimestamp(),
        })
      );

      await assertSucceeds(
        setDoc(doc(providerDb, 'contractVersions/ver_2'), {
          contractId: 'ct_1',
          folio: 'FST-2026-TEST01',
          versionNumber: 2,
          clientId: 'client_1',
          providerOwnerId: 'prov_owner_1',
          createdByUid: 'prov_owner_1',
          createdByRole: 'provider',
          changeSummary: 'Ajuste de precio v2',
          canonicalText: v2Text,
          documentSha256: v2Sha,
          integritySeal: fakeSeal('ver_2'),
          totalAmount: 12000,
          depositAmount: 4000,
          balanceAmount: 8000,
          commissionRate: 0.10,
          commissionAmount: 1200,
          serviceDescription: 'Banquete completo para 120 personas en jardín.',
          eventDate: '2027-06-15',
          eventLocation: 'Acámbaro, Guanajuato',
          cancellationPolicySummary: 'Política activa FESTIVA del 10% sobre cargos retenidos.',
          termsAndObligations: 'Obligaciones generales de prestación de servicio.',
          generatedAtIso: '2026-12-05T14:10:00.000Z',
          createdAt: serverTimestamp(),
        })
      );

      await assertSucceeds(
        updateDoc(doc(clientDb, 'contracts/ct_1'), {
          clientAcceptedVersion: 2,
          clientAcceptedAtIso: '2026-12-05T14:12:00.000Z',
          status: 'pending_provider',
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(providerDb, 'contracts/ct_1'), {
          providerAcceptedVersion: 2,
          providerAcceptedAtIso: '2026-12-05T14:13:00.000Z',
          formalizedAtIso: '2026-12-05T14:13:00.000Z',
          status: 'formalized',
          updatedAt: serverTimestamp(),
        })
      );

      // Positive: Deepest update branch (Action 7: open dispute) & Action 5 (cancel with 10% platform fee split)
      await assertSucceeds(
        updateDoc(doc(clientDb, 'contracts/ct_1'), {
          status: 'disputed',
          disputeReason: 'Solicitud de revisión de horario de montaje.',
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(clientDb, 'contracts/ct_1'), {
          status: 'cancelled',
          cancellationReason: 'Cancelación de prueba conforme a política vigente.',
          cancelledByRole: 'client',
          splitClientRefund: 3200,
          splitProviderPayout: 720,
          splitPlatformFee: 80,
          splitPolicyTier: '20% retenido · 10% comisión FESTIVA sobre cargo retenido',
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('enforces remaining Dirty Dozen payloads (ID poisoning, orphan subcollections, quotes, providers, listings, RSVPs)', async () => {
      const now = new Date();
      await seedNamedDoc('events', 'ev_other', {
        ownerId: 'owner_other',
        name: 'Evento Ajeno',
        category: 'boda',
        date: '2027-05-01',
        location: 'León',
        estimatedGuests: 50,
        budget: 20000,
        status: 'planning',
        createdAt: now,
        updatedAt: now,
      });
      await seedNamedDoc('quotes', 'quote_rejected', {
        eventId: 'ev_other',
        eventName: 'Evento Ajeno',
        clientId: 'user_1',
        clientName: 'Cliente 1',
        providerId: 'prov_1',
        providerOwnerId: 'prov_owner_1',
        providerName: 'Proveedor 1',
        requestNotes: 'Cotización inicial',
        status: 'rejected',
        createdAt: now,
        updatedAt: now,
      });
      await seedNamedDoc('quotes', 'quote_requested', {
        eventId: 'ev_other',
        eventName: 'Evento Ajeno',
        clientId: 'user_1',
        clientName: 'Cliente 1',
        providerId: 'prov_1',
        providerOwnerId: 'prov_owner_1',
        providerName: 'Proveedor 1',
        requestNotes: 'Cotización inicial',
        status: 'requested',
        createdAt: now,
        updatedAt: now,
      });
      await seedNamedDoc('providers', 'prov_1', {
        ownerId: 'prov_owner_1',
        businessName: 'Música Real',
        categoryId: 'musica',
        description: 'Grupo versátil para eventos sociales.',
        city: 'Acámbaro',
        state: 'Guanajuato',
        priceFrom: 8000,
        currency: 'MXN',
        approvalStatus: 'pending',
        isFeatured: false,
        isDemo: false,
        ratingAvg: 0,
        reviewCount: 0,
        createdAt: now,
        updatedAt: now,
      });
      await seedNamedDoc('providerListings', 'lst_pending', {
        listingId: 'lst_pending',
        providerId: 'prov_1',
        ownerId: 'prov_owner_1',
        providerName: 'Música Real',
        providerApproved: false,
        providerVerified: false,
        title: 'Paquete Versátil',
        description: 'Audio, iluminación y 5 horas de música en vivo.',
        category: 'musica',
        subcategory: 'grupo',
        images: [],
        pricingType: 'fixed',
        price: 8000,
        billingUnit: 'evento',
        currency: 'MXN',
        location: 'Acámbaro',
        state: 'Guanajuato',
        serviceAreas: ['Acámbaro'],
        eventTypes: ['Boda'],
        availability: 'available',
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });

      const userDb = openNamedClientDb('user_1', { email: 'user1@festiva.mx', email_verified: true });
      const provDb = openNamedClientDb('prov_owner_1', { email: 'prov1@festiva.mx', email_verified: true });
      const anonDb = openNamedClientDb(null);

      // DD-03: ID > 128 chars
      await assertFails(
        setDoc(doc(userDb, `events/${'x'.repeat(135)}`), {
          ownerId: 'user_1',
          name: 'Evento Largo',
          category: 'boda',
          date: '2027-01-01',
          location: 'Acámbaro',
          estimatedGuests: 20,
          budget: 1000,
          status: 'planning',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // DD-04: Orphan task
      await assertFails(
        setDoc(doc(userDb, 'events/non_existent/tasks/task_1'), {
          ownerId: 'user_1',
          eventId: 'non_existent',
          title: 'Cotizar flores',
          phase: 'checklist',
          priority: 'alta',
          completed: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // DD-05: Cross-owner guest injection
      await assertFails(
        setDoc(doc(userDb, 'events/ev_other/guests/guest_1'), {
          ownerId: 'user_1',
          eventId: 'ev_other',
          fullName: 'Infiltrado',
          rsvpStatus: 'confirmed',
          companions: 0,
          checkedIn: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // DD-06: Timestamp forgery
      await assertFails(
        setDoc(doc(userDb, 'events/ev_forged_time'), {
          ownerId: 'user_1',
          name: 'Evento Pasado',
          category: 'boda',
          date: '2027-01-01',
          location: 'Acámbaro',
          estimatedGuests: 20,
          budget: 1000,
          status: 'planning',
          createdAt: Timestamp.fromMillis(Date.now() - 60000),
          updatedAt: serverTimestamp(),
        })
      );

      // DD-08 & DD-09: Terminal quote override & client overwriting proposedAmount
      await assertFails(
        updateDoc(doc(userDb, 'quotes/quote_rejected'), {
          status: 'hired',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(userDb, 'quotes/quote_requested'), {
          proposedAmount: 1,
          status: 'quoted',
          updatedAt: serverTimestamp(),
        })
      );

      // DD-10 & DD-19: Provider cannot self-approve or alter ratingAvg
      await assertFails(
        updateDoc(doc(provDb, 'providers/prov_1'), {
          ratingAvg: 5,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(provDb, 'providers/prov_self'), {
          ownerId: 'prov_owner_1',
          businessName: 'Auto Aprobado',
          categoryId: 'musica',
          description: 'Intento de auto-aprobación al registrar.',
          city: 'Acámbaro',
          state: 'Guanajuato',
          priceFrom: 5000,
          currency: 'MXN',
          approvalStatus: 'approved',
          isFeatured: false,
          isDemo: false,
          ratingAvg: 0,
          reviewCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // DD-20, DD-21, DD-22: Pending provider listing rules & public denial
      await assertFails(
        setDoc(doc(provDb, 'providerListings/lst_unapproved'), {
          listingId: 'lst_unapproved',
          providerId: 'prov_1',
          ownerId: 'prov_owner_1',
          providerName: 'Música Real',
          providerApproved: true,
          providerVerified: true,
          title: 'Intento publicado',
          description: 'Descripción válida con más de diez caracteres.',
          category: 'musica',
          subcategory: 'grupo',
          images: [],
          pricingType: 'fixed',
          price: 8000,
          billingUnit: 'evento',
          currency: 'MXN',
          location: 'Acámbaro',
          state: 'Guanajuato',
          serviceAreas: ['Acámbaro'],
          eventTypes: ['Boda'],
          availability: 'available',
          status: 'published',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(updateDoc(doc(userDb, 'providerListings/lst_pending'), { title: 'Secuestrado', updatedAt: serverTimestamp() }));
      await assertFails(getDoc(doc(anonDb, 'providerListings/lst_pending')));

      // Positive: Approved provider can create & update a published listing within expression limits
      await seedNamedDoc('providers', 'prov_approved', {
        ownerId: 'prov_owner_1',
        businessName: 'Banquetes Reales',
        categoryId: 'banquetes',
        description: 'Servicio integral de banquetes en Guanajuato.',
        city: 'Acámbaro',
        state: 'Guanajuato',
        priceFrom: 12000,
        currency: 'MXN',
        approvalStatus: 'approved',
        isFeatured: false,
        isDemo: false,
        ratingAvg: 4.8,
        reviewCount: 12,
        createdAt: now,
        updatedAt: now,
      });
      await assertSucceeds(
        setDoc(doc(provDb, 'providerListings/lst_approved_1'), {
          listingId: 'lst_approved_1',
          providerId: 'prov_approved',
          ownerId: 'prov_owner_1',
          providerName: 'Banquetes Reales',
          providerApproved: true,
          providerVerified: true,
          title: 'Banquete 3 Tiempos',
          description: 'Incluye mobiliario, loza, cristalería y meseros por 6 horas.',
          category: 'banquetes',
          subcategory: 'menu',
          images: [],
          pricingType: 'fixed',
          price: 12000,
          billingUnit: 'evento',
          currency: 'MXN',
          location: 'Acámbaro',
          state: 'Guanajuato',
          serviceAreas: ['Acámbaro'],
          eventTypes: ['Boda'],
          availability: 'available',
          status: 'published',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(provDb, 'providerListings/lst_approved_1'), {
          title: 'Banquete 3 Tiempos Premium',
          price: 13500,
          updatedAt: serverTimestamp(),
        })
      );

      // DD-11: Unauthenticated RSVP list denied
      await assertFails(getDocs(collection(anonDb, 'invitations/inv_1/rsvps')));
    });

    it('enforces Firebase Storage rules for target bucket, verified image uploads, list denial, and forbidden paths', async () => {
      const bucketUrl = `gs://${TARGET_STORAGE_BUCKET}`;
      const wrongBucketUrl = 'gs://other-untrusted-bucket.appspot.com';
      const verifiedCtx = testEnv.authenticatedContext('prov_owner_1', { email: 'prov@festiva.mx', email_verified: true });
      const unverifiedCtx = testEnv.authenticatedContext('unverified_1', { email: 'unverified@festiva.mx', email_verified: false });
      const anonCtx = testEnv.unauthenticatedContext();

      const validPath = 'providerListings/prov_1/lst_1/portada_1.jpg';
      const imageBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

      const upload = (
        ctx: ReturnType<RulesTestEnvironment['authenticatedContext']>,
        filePath: string,
        contentType: string,
        targetBucketUrl = bucketUrl
      ) => Promise.resolve(ctx.storage(targetBucketUrl).ref(filePath).put(imageBytes, { contentType }));

      // Positive: verified user uploads allowed image to target bucket & reads/deletes it
      const verifiedFileRef = verifiedCtx.storage(bucketUrl).ref(validPath);
      await assertSucceeds(upload(verifiedCtx, validPath, 'image/jpeg'));
      await assertSucceeds(verifiedFileRef.getDownloadURL());

      // Negative: listAll is explicitly blocked (allow list: if false)
      await assertFails(verifiedCtx.storage(bucketUrl).ref('providerListings/prov_1/lst_1').listAll());

      // Negative: unauthenticated and unverified users cannot upload or delete
      await assertFails(upload(anonCtx, 'providerListings/prov_1/lst_1/anon.jpg', 'image/jpeg'));
      await assertFails(upload(unverifiedCtx, 'providerListings/prov_1/lst_1/unver.jpg', 'image/jpeg'));
      await assertFails(anonCtx.storage(bucketUrl).ref(validPath).delete());

      // Negative: disallowed MIME type, wrong path, or wrong bucket
      await assertFails(
        upload(verifiedCtx, 'providerListings/prov_1/lst_1/script.pdf', 'application/pdf')
      );
      await assertFails(
        upload(verifiedCtx, 'private/secret.jpg', 'image/jpeg')
      );
      await assertFails(
        upload(verifiedCtx, validPath, 'image/jpeg', wrongBucketUrl)
      );

      // Positive: verified user can clean up allowed asset
      await assertSucceeds(verifiedFileRef.delete());
    });
  });
}

const isDirectTestExecution =
  Boolean(process.env.NODE_TEST_CONTEXT) ||
  (typeof process.argv[1] === 'string' && process.argv[1].endsWith('firestore.rules.test.ts'));

if (isDirectTestExecution) {
  registerFirestoreRulesTestSuite();
}
