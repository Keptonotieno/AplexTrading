# Security Summary

- **Files Reviewed**: Backend server (`server.ts`), database and storage security rules (`firestore.rules`, `storage.rules`, `firestore.rules.test.ts`, `security_spec.md`), authentication & Firebase client integration (`src/lib/firebase.ts`, `src/lib/authHelpers.ts`, `src/lib/firestore-helpers.ts`, `src/lib/exporters.ts`), data services (`src/services/mentorshipService.ts`, `src/services/storageService.ts`), and UI components (`src/components/AuthPortal.tsx`, `src/components/AppShell.tsx`, `src/components/AuthenticatedImage.tsx`, `src/components/student/LearningCentreView.tsx`, `src/components/student/DailyTradingSummaryCard.tsx`, `src/components/admin/AdminProgramme.tsx`, `src/components/ErrorBoundary.tsx`).

| Risk Area | Issue Found | Fix Implemented | Status |
| :--- | :--- | :--- | :--- |
| Server Headers & Origin Control | Missing HTTP security headers, `X-Powered-By` banner exposure, missing reverse-proxy trust setting, and no explicit cross-origin validation on `/api/*`. | Disabled `X-Powered-By`, configured `trust proxy = 1`, added `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, conditional `Strict-Transport-Security`, `Cache-Control: no-store` on `/api/*`, and strict browser `Origin` allowlist checks (`server.ts`). | Resolved |
| Rate Limiting & Token Validation | Sliding-window rate-limit map lacked stale-bucket pruning; token middleware did not verify JWT shape, request timeouts, or disabled-account flags. | Added bounded pruning (`MAX_RATE_BUCKETS = 5000`), combined IP + user UID rate-limit keys, `Retry-After` headers, JWT regex pre-checks, `AbortSignal.timeout(8000)` timeouts, and disabled-account rejection (`server.ts`). | Resolved |
| File Upload & Download Confinement | Screenshot endpoints joined path segments without canonical boundary checks or download content-type/nosniff enforcement; AI chart review did not forbid redirects or credentials on Firebase Storage fetches. | Added `resolveSafeUploadPath` enforcing `path.resolve` containment inside `uploads/`, set explicit image `Content-Type`, `Content-Disposition: inline`, and `Cache-Control: private, no-store` headers, and added `redirect: 'error'`, credential rejection, and request timeouts (`server.ts`). | Resolved |
| AI Input & Error Handling | Portfolio and AI routes lacked array upper bounds, prompt control-character stripping, metrics field filtering, and returned raw upstream error strings. | Bounded array sizes on calculation routes, stripped ASCII control characters from prompt strings, filtered `metrics` to explicit numeric keys, and sanitized `502` responses (`server.ts`). | Resolved |
| Scriptable Links & Image Sources | External `videoUrl`, `photoUrl`, `providerHelpUrl`, and screenshot `imageUrl` lacked URL protocol allowlists at both the client and Firestore rule layers. | Added `sanitizeSafeHttpUrl` and `sanitizeSafeImageSrc` across UI links, avatars, image loaders, and write services (`src/lib/firestore-helpers.ts`, `LearningCentreView.tsx`, `AdminProgramme.tsx`, `AppShell.tsx`, `AuthenticatedImage.tsx`, `AuthPortal.tsx`, `mentorshipService.ts`), backed by regex checks in `firestore.rules` and filename/UID regex checks in `storage.rules`. | Resolved |
| Spreadsheet Export Injection | CSV export cells beginning with formula trigger characters (`=`, `+`, `-`, `@`, tab, carriage return) were written unescaped into `.csv` downloads. | Added formula neutralization prefixing (`'`) for string formula triggers while preserving signed numbers, plus filename sanitization in `downloadBlob` (`src/lib/exporters.ts`). | Resolved |
| Database Privilege & Ownership Integrity | `/admins/{adminId}` allowed deleting bootstrapped admin records and updating `createdAt`; `/challengeParticipants` did not verify ownership of referenced `accountId`; `/tradeEditLogs` did not confirm trade ownership. | Split admin create/update rules with immutable `uid`/`createdAt` and bootstrapped-owner delete protection, verified `tradingAccounts` ownership on challenge enrollment, verified `trades` ownership on edit-log creation, and bounded account/transaction numbers (`firestore.rules`). | Resolved |

## Safeguards Verified

| Safeguard | Scope & Behavior | Reference |
| :--- | :--- | :--- |
| Server-side Firebase ID Token & Admin Verification | Protected `/api/*` endpoints verify Google Identity Toolkit tokens and require verified admin status for `/api/auth/verify-admin`. | `server.ts` |
| Magic-Byte Image Verification & Private Access Control | Screenshot uploads inspect binary PNG/JPEG/WEBP signatures up to 5 MB and restrict downloads/deletions to the owner UID or verified mentor admins. | `server.ts`, `storage.rules` |
| Isolated Contact PII & Opt-In Leaderboard | Student contact fields (`email`, `phone`, `country`) reside under `/users/{uid}/private/info`; leaderboard reads require `optedIn == true`, owner, or admin. | `firestore.rules` |
| React Escaping & Safe Error Surfaces | Zero raw HTML injection or `eval` sinks exist across `src/`; Firestore permission error metadata is parsed cleanly before UI display during onboarding. | `src/components/`, `src/lib/firestore-helpers.ts` |
| Dependency Audit (`bun audit`) | 9 transitive advisories exist only inside upstream tooling/compat sub-packages (`eslint > cross-spawn`, `firebase > @grpc/grpc-js`, `firebase > websocket-driver`), none of which are invoked by browser runtime bundles or Node server routes. | `bun.lock`, `package.json` |

---

## PoC Verification

### 1. Unauthorized Cross-Origin Browser Request Rejected on `/api/*`
1. **Scenario**: A third-party site attempts to call `/api/auth/verify-admin` or `/api/uploads/screenshot` from an untrusted origin (`https://untrusted.example.com`).
2. **Trace**: `server.ts` runs the `/api` origin middleware via `isAllowedBrowserOrigin`, checks `Origin` against the same host, `tradenova.keptonokoth.workers.dev`, `localhost`, and `.run.app`, and immediately terminates untrusted origins with HTTP `403 Cross-origin request denied.` without emitting `Access-Control-Allow-Origin`.

### 2. Path Traversal & Malformed File Reference Blocked on Screenshot Endpoints
1. **Scenario**: An authenticated user supplies `..` segments or non-image extensions to `GET /api/screenshots/:uid/:filename` or `POST /api/ai/chart-review`.
2. **Trace**: `server.ts` checks `SAFE_UID_REGEX` and filename regex `^[a-zA-Z0-9_.-]+\.(png|jpg|webp)$`, then resolves `path.resolve(UPLOADS_DIR, targetUid, safeFile)` inside `resolveSafeUploadPath` and verifies `.startsWith(UPLOADS_DIR + path.sep)` before touching the filesystem, returning HTTP `400` or `403`.

### 3. Scriptable URL (`javascript:`) Blocked in Learning Resources & Avatars
1. **Scenario**: Someone attempts to store or render `javascript:alert(1)` inside `learningMaterials.videoUrl` or `users.photoUrl`.
2. **Trace**:
   - **Database Layer**: `firestore.rules` rejects writes unless `videoUrl` matches `^https?://.*` and `photoUrl` matches `^https://.*`.
   - **Application Layer**: `AdminProgramme.tsx` rejects invalid schemes on submit, `mentorshipService.ts` strips non-HTTP(S) values via `sanitizeSafeHttpUrl`, and `LearningCentreView.tsx` / `AppShell.tsx` / `AuthenticatedImage.tsx` validate protocols before rendering any `<a>` or `<img>` element.

### 4. CSV Formula Injection Neutralized in Journal Exports
1. **Scenario**: A trade strategy or notes field starts with `=CMD(...)`, `+SUM(...)`, `-1+...`, or `@IMPORTXML(...)` and the student exports their journal via `exportTradesToCsv`.
2. **Trace**: `src/lib/exporters.ts` runs `escapeCsv`, leaves numeric primitives untouched, detects leading formula characters on string cells, prefixes them with `'`, and sanitizes the output filename inside `downloadBlob`.

### 5. Foreign Account Challenge Enrollment & Bootstrapped Admin Deletion Blocked
1. **Scenario**: A student tries enrolling in a challenge cycle using another student's `accountId`, or a secondary admin tries deleting a bootstrapped owner document in `/admins/{uid}`.
2. **Trace**: `firestore.rules` enforces `get(/databases/$(database)/documents/tradingAccounts/$(incoming().accountId)).data.userId == incoming().userId` on `/challengeParticipants` creation and blocks deletion when `existing().email in ['keptonokoth@gmail.com', 'keptonotieno@gmail.com']` on `/admins/{adminId}`.
