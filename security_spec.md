# Audio Box Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity Integrity**: Every user profile, voice note, project, backup, and cloud sound record must bind `ownerId` (or `uid`) strictly to `request.auth.uid` on creation, and `ownerId` is immutable on update.
2. **Email Verification**: All Firestore mutations require `request.auth.token.email_verified == true`.
3. **PII Isolation**: `users/{userId}` documents (containing `email`) are strictly readable and writable only by `request.auth.uid == userId`. No collection allows blanket `isSignedIn()` reads on user PII.
4. **Master Gate Relational Sync**: `projects/{projectId}/tracks/{trackId}` and `projects/{projectId}/backups/{backupId}` validate existence and ownership/collaboration access via `get(/databases/$(database)/documents/projects/$(projectId))`.
5. **Strict Temporal & Boundary Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`. All strings enforce explicit `.size()` bounds; all arrays enforce `.size() <= MAX`; all document IDs match `^[a-zA-Z0-9_\-]+$`.
6. **Zero Shadow Fields**: Every create checks `keys().hasAll(...) && keys().hasOnly(...)`; every update checks `affectedKeys().hasOnly(...)` inside named action branches.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on VoiceNote Create**: Creating `/voiceNotes/n1` with `ownerId: "victim-uid"` when authenticated as `"attacker-uid"`. -> Expected: `PERMISSION_DENIED`.
2. **Shadow Field Injection on Project Create**: Creating `/projects/p1` with all required fields plus `isAdmin: true`. -> Expected: `PERMISSION_DENIED`.
3. **Unverified Email Write**: Writing `/voiceNotes/n2` with `request.auth.token.email_verified == false`. -> Expected: `PERMISSION_DENIED`.
4. **PII Blanket Read**: Reading `/users/victim-uid` while authenticated as `"attacker-uid"`. -> Expected: `PERMISSION_DENIED`.
5. **Path ID Poisoning**: Creating `/projects/invalid$id*with/chars` or > 128 chars. -> Expected: `PERMISSION_DENIED`.
6. **Immutable Owner Tampering**: Updating `/projects/p1` to change `ownerId` to `"attacker-uid"`. -> Expected: `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Creating `/voiceNotes/n3` with client-backdated `createdAt` (`!= request.time`). -> Expected: `PERMISSION_DENIED`.
8. **Unbounded Array Exhaustion**: Creating `/voiceNotes/n4` with 500 `tags` (`> 10`). -> Expected: `PERMISSION_DENIED`.
9. **Value Type Poisoning on Update**: Updating `/projects/p1` with `bpm: "fast"` instead of a number within `[40, 240]`. -> Expected: `PERMISSION_DENIED`.
10. **Orphaned Track Subcollection Write**: Creating `/projects/nonexistent/tracks/t1` when parent project does not exist. -> Expected: `PERMISSION_DENIED`.
11. **Non-Owner Backup Read/Write**: Reading or creating `/projects/p1/backups/b1` when authenticated as a non-owner (even if `isCollabOpen == true`). -> Expected: `PERMISSION_DENIED`.
12. **Blanket List Query Scraping**: Listing `/voiceNotes` without `where("ownerId", "==", request.auth.uid)`. -> Expected: `PERMISSION_DENIED`.
