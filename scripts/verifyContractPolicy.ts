import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ACTIVE_CANCELLATION_POLICY_SUMMARY,
  DEFAULT_TERMS_AND_OBLIGATIONS,
  FESTIVA_COMMISSION_RATE,
  MEXICAN_LEGAL_COMPLIANCE_NOTICE,
  buildCanonicalContractText,
  calculateCancellationSplit,
  computeContractFinancials,
} from '../src/lib/contractEngine.ts';
import { DIRTY_DOZEN_CASES } from '../firestore.rules.test.ts';

const root = process.cwd();
const readUtf8 = (relPath: string) => fs.readFileSync(path.resolve(root, relPath), 'utf8');

function run() {
  const spec = readUtf8('security_spec.md');
  const rules = readUtf8('firestore.rules');
  const serverSource = readUtf8('server.ts');
  const contractsHubSource = readUtf8('src/components/ContractsHub.tsx');

  // 1. Specification check (single approved policy: 10% / 0.10 & unified super_admin)
  assert.match(spec, /Comisión Comercial Fija \(10%\).*`0\.10`/s, 'security_spec.md rule 10 must specify 10% / 0.10');
  assert.match(spec, /Commission Rate Tampering.*commissionRate != 0\.10/s, 'security_spec.md DD-17 must reject commissionRate != 0.10');
  assert.doesNotMatch(spec, /0\.07|\b7%/, 'security_spec.md must not retain conflicting 7% / 0.07 policy');
  assert.doesNotMatch(spec, /correo maestro/i, 'security_spec.md must not reference a hardcoded master email policy');
  assert.match(spec, /super_admin/, 'security_spec.md must reference unified super_admin policy');

  // 2. Contract engine check (rate, financial calculations, cancellation split, policy copy)
  assert.equal(FESTIVA_COMMISSION_RATE, 0.10, 'FESTIVA_COMMISSION_RATE must equal 0.10');

  const financials = computeContractFinancials(10000, 3000);
  assert.equal(financials.totalAmount, 10000);
  assert.equal(financials.depositAmount, 3000);
  assert.equal(financials.balanceAmount, 7000);
  assert.equal(financials.commissionRate, 0.10);
  assert.equal(financials.commissionAmount, 1000);

  assert.match(ACTIVE_CANCELLATION_POLICY_SUMMARY, /10%/);
  assert.doesNotMatch(ACTIVE_CANCELLATION_POLICY_SUMMARY, /0\.07|\b7%/);
  assert.match(DEFAULT_TERMS_AND_OBLIGATIONS, /10% \(0\.10\)/);
  assert.doesNotMatch(DEFAULT_TERMS_AND_OBLIGATIONS, /0\.07|\b7%/);

  // Cancellation split checks across all tiers
  const tier2 = calculateCancellationSplit({
    totalAmount: 10000,
    amountCovered: 5000,
    eventDate: '2027-06-01',
    cancelledByRole: 'client',
    referenceDateIso: '2027-04-01T12:00:00Z',
  });
  // 20% retained = 1000 -> 10% FESTIVA = 100, 90% provider = 900, 80% refund = 4000
  assert.equal(tier2.commissionRate, 0.10);
  assert.equal(tier2.splitClientRefund, 4000);
  assert.equal(tier2.splitPlatformFee, 100);
  assert.equal(tier2.splitProviderPayout, 900);

  const tier3 = calculateCancellationSplit({
    totalAmount: 10000,
    amountCovered: 5000,
    eventDate: '2027-06-01',
    cancelledByRole: 'client',
    referenceDateIso: '2027-05-12T12:00:00Z',
  });
  // 50% retained = 2500 -> 10% FESTIVA = 250, 90% provider = 2250, 50% refund = 2500
  assert.equal(tier3.splitClientRefund, 2500);
  assert.equal(tier3.splitPlatformFee, 250);
  assert.equal(tier3.splitProviderPayout, 2250);

  const tier1 = calculateCancellationSplit({
    totalAmount: 10000,
    amountCovered: 5000,
    eventDate: '2027-06-01',
    cancelledByRole: 'provider',
    referenceDateIso: '2027-05-25T12:00:00Z',
  });
  assert.equal(tier1.splitClientRefund, 5000);
  assert.equal(tier1.splitPlatformFee, 0);
  assert.equal(tier1.splitProviderPayout, 0);

  // 3. Emitted canonical contract document, PDF generator copy, and UI copy
  const emittedText = buildCanonicalContractText({
    folio: 'FST-2026-POLICY',
    quoteId: 'quote_123',
    eventId: 'event_123',
    versionNumber: 1,
    generatedAtIso: '2026-12-05T14:00:00.000Z',
    clientId: 'client_uid_1',
    clientName: 'Cliente Demo',
    providerId: 'prov_1',
    providerOwnerId: 'prov_uid_1',
    providerBusinessName: 'Banquetes Demo',
    serviceCategory: 'banquetes',
    serviceDescription: 'Servicio completo de banquete para 100 personas.',
    eventName: 'Boda Demo',
    eventDate: '2027-06-15',
    eventLocation: 'Acambaro, Guanajuato',
    ...financials,
    cancellationPolicySummary: ACTIVE_CANCELLATION_POLICY_SUMMARY,
    termsAndObligations: DEFAULT_TERMS_AND_OBLIGATIONS,
    legalNotice: MEXICAN_LEGAL_COMPLIANCE_NOTICE,
  });

  assert.match(emittedText, /Comisión comercial inicial FESTIVA \(10%\): \$1,000\.00 \(1000\.00 MXN · tasa 0\.10\)/);
  assert.doesNotMatch(emittedText, /0\.07|\b7%/, 'Emitted canonical contract text must not contain 7% or 0.07');
  assert.doesNotMatch(serverSource, /0\.07|\b7%/, 'server.ts emitted PDF/contract logic must not contain 7% or 0.07');
  assert.match(serverSource, /Comisión comercial FESTIVA \(10%\).*tasa fija 0\.10/);
  assert.doesNotMatch(contractsHubSource, /\b7%|0\.07/, 'ContractsHub UI must not display hardcoded 7%');

  // 4. Firestore rules consistency with engine & spec
  const isValidContractBlock = rules.match(/function isValidContract\(data\) \{[\s\S]*?\n    \}/)?.[0] || '';
  const isValidVersionBlock = rules.match(/function isValidContractVersion\(data\) \{[\s\S]*?\n    \}/)?.[0] || '';
  const canCreateContractBlock = rules.match(/function canCreateContract\(inData, contractId\) \{[\s\S]*?\n    \}/)?.[0] || '';
  const canCreateVersionBlock = rules.match(/function canCreateContractVersion\(inData, versionId\) \{[\s\S]*?\n    \}/)?.[0] || '';
  const contractsMatchBlock = rules.match(/match \/contracts\/\{contractId\} \{[\s\S]*?\n    \}/)?.[0] || '';
  const versionsMatchBlock = rules.match(/match \/contractVersions\/\{versionId\} \{[\s\S]*?\n    \}/)?.[0] || '';
  const isAdminBlock = rules.match(/function isAdmin\(\) \{[\s\S]*?\n    \}/)?.[0] || '';

  assert.ok(isValidContractBlock.includes('data.commissionRate == 0.10'), 'isValidContract must require commissionRate == 0.10');
  assert.ok(isValidVersionBlock.includes('data.commissionRate == 0.10'), 'isValidContractVersion must require commissionRate == 0.10');
  assert.ok(
    contractsMatchBlock.includes('canCreateContract(') && canCreateContractBlock.includes('isValidContract(inData)'),
    'contracts create rule must enforce isValidContract (including commissionRate == 0.10)'
  );
  assert.ok(
    versionsMatchBlock.includes('canCreateContractVersion(') && canCreateVersionBlock.includes('isValidContractVersion(inData)'),
    'contractVersions create rule must enforce isValidContractVersion (including commissionRate == 0.10)'
  );
  assert.doesNotMatch(rules, /0\.07/, 'firestore.rules must not contain conflicting 0.07 rate');
  assert.doesNotMatch(rules, /lift884@gmail\.com|isBootstrappedAdmin/, 'firestore.rules must use unified super_admin / admins policy without hardcoded email');
  assert.ok(
    isAdminBlock.includes("request.auth.token.get('super_admin', false) == true") ||
      isAdminBlock.includes('request.auth.token.super_admin == true'),
    'isAdmin() must verify super_admin claim'
  );

  // 5. Dirty Dozen test catalog link check
  const dd17 = DIRTY_DOZEN_CASES.find((c) => c.id === 'DD-17');
  assert.ok(dd17, 'DD-17 must exist in firestore.rules.test.ts');
  assert.match(dd17.description, /0\.10/, 'DD-17 test case must enforce 0.10');

  console.log('CONTRACT_POLICY_CONSISTENCY_VERIFIED: spec + engine + rules + emitted documents all match 10% (0.10) and super_admin policy.');
}

run();
