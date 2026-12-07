# LIFETRACK Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership & Verified Email**: Every user profile and subcollection document under `/users/{userId}` is readable and writable exclusively by the authenticated, email-verified user whose `request.auth.uid == userId`. No cross-user reads or blanket `list` queries on `/users` are permitted.
2. **Identity & Parent Binding**: Every subcollection document (`transactions`, `savings_goals`, `recurring_items`, `food_logs`, `meal_photos`, `health_logs`, `health_routines`, `inventory_items`, `journal_entries`, `goals`) must carry `userId == userId == request.auth.uid` and verify parent user existence (`existsAfter` / `exists`), and `userId` is immutable after creation.
3. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on creation and every update.
4. **Strict Schema Keys & Bounded Payloads**: Every `create` checks `keys().hasAll(...)` and `keys().hasOnly(...)`; every `update` uses action-scoped `affectedKeys().hasOnly(...)` combined with full `isValid[Entity]()` validation. Every string has an explicit `.size()` ceiling, every numeric amount/counter is bounded, and arrays (`habitsCompleted`, `medicineTaken`) are capped at 20 items.
5. **Safe Meal Photo URIs**: `meal_photos` documents restrict `dataUrl` to `^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$` with `size() <= 220000`, blocking `javascript:` or oversized blobs.
6. **Terminal Goal Locking**: Once a `Goal` or `SavingsGoal` reaches `status == 'completed'`, direct field tampering is blocked unless explicitly reopened via the `reopen` action (`status -> 'active'`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read/Write**: User B attempts to read or create `/users/{userA}/transactions/{txId}` -> `PERMISSION_DENIED` (`request.auth.uid == userId` fails).
2. **Unverified Email Spoof**: Caller has `email_verified: false` -> `PERMISSION_DENIED` (`isVerified()` fails).
3. **UID Spoofing in Body**: User A creates transaction in `/users/{userA}/transactions/tx1` with `userId: "userB"` -> `PERMISSION_DENIED` (`data.userId == userId` fails).
4. **Shadow Field Injection**: User A adds `isAdmin: true` or `role: "superuser"` to `/users/{userA}` -> `PERMISSION_DENIED` (`keys().hasOnly(...)` fails).
5. **Blanket User List Scraping**: Authenticated user queries `collection(db, "users")` -> `PERMISSION_DENIED` (`allow list: if false;` on `/users`).
6. **ID Poisoning**: Caller attempts `create` at `/users/{userA}/transactions/../../other` or 500-char ID -> `PERMISSION_DENIED` (`isValidId()` fails).
7. **Timestamp Forgery**: Caller passes backdated `createdAt` or `updatedAt` not matching `request.time` -> `PERMISSION_DENIED`.
8. **Immutable Field Mutation**: Caller updates `createdAt` or `userId` on an existing transaction -> `PERMISSION_DENIED` (`affectedKeys().hasOnly(...)` and immutability gate fail).
9. **Value Type Poisoning**: Caller sends `amount: "520"` (string instead of number) or negative `amount: -100` -> `PERMISSION_DENIED` (`is number` & range check fail).
10. **Array Overflow / Denial of Wallet**: Caller sends 500 items in `health_logs.habitsCompleted` -> `PERMISSION_DENIED` (`size() <= 20` fails).
11. **XSS Data URI Injection**: Caller stores `dataUrl: "javascript:alert(1)"` or `"data:text/html,<script>..."` in `meal_photos` -> `PERMISSION_DENIED` (regex fails).
12. **Terminal State Bypass**: Caller mutates `targetAmount` on a `completed` `Goal` without reopening -> `PERMISSION_DENIED`.
