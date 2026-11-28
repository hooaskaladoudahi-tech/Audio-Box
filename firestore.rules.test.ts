/**
 * Audio Box Firestore Security Rules Specification Verification
 * Verifies the 12 Dirty Dozen adversarial scenarios defined in security_spec.md.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on VoiceNote Create',
    collectionPath: '/voiceNotes/note_spoof_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { ownerId: 'victim_uid', title: 'Spoofed' },
  },
  {
    id: 2,
    name: 'Shadow Field Injection on Project Create',
    collectionPath: '/projects/proj_shadow_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { title: 'Test', isAdmin: true },
  },
  {
    id: 3,
    name: 'Unverified Email Write',
    collectionPath: '/voiceNotes/note_unverified_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'PII Blanket Read on /users/{userId}',
    collectionPath: '/users/victim_uid',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Path ID Poisoning',
    collectionPath: '/projects/bad$id_123',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Immutable Owner Tampering',
    collectionPath: '/projects/proj_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { ownerId: 'attacker_uid' },
  },
  {
    id: 7,
    name: 'Timestamp Forgery',
    collectionPath: '/voiceNotes/note_time_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 8,
    name: 'Unbounded Array Exhaustion',
    collectionPath: '/voiceNotes/note_arr_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { tags: Array.from({ length: 50 }, (_, i) => `tag_${i}`) },
  },
  {
    id: 9,
    name: 'Value Type Poisoning on Update',
    collectionPath: '/projects/proj_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { bpm: 'fast' },
  },
  {
    id: 10,
    name: 'Orphaned Track Subcollection Write',
    collectionPath: '/projects/missing_parent/tracks/t_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Non-Owner Backup Read/Write',
    collectionPath: '/projects/proj_1/backups/b_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket List Query Scraping',
    collectionPath: '/voiceNotes',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
  },
];
