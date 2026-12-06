/**
 * FESTIVA 1.0 - Firestore Security Rules Test Suite (Dirty Dozen Verification)
 * Designed for @firebase/rules-unit-testing against Firestore Emulator.
 */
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
  {
    id: 'DD-23',
    collection: '/users/user_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'New account attempting to register with combined accountType both',
    payload: { uid: 'user_1', displayName: 'Cuenta combinada', email: 'both@example.com', accountType: 'both' },
  },
  {
    id: 'DD-24',
    collection: '/users/user_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'User attempting to change immutable accountType after registration',
    payload: { accountType: 'provider' },
  },
];
