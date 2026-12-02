# Make My Marriage project status

Last updated: 2 December 2026

This file tracks delivered features and the project's current state. Read it before starting feature work and update it when a major feature is delivered or its status materially changes.

## Current state

The scaffold and responsive public homepage are complete within their stated scope. The homepage previews use illustrative, read-only data. The private application includes email/password registration, Google login, email-code password recovery, membership-scoped My Weddings, private wedding creation, recoverable deletion and restoration, co-owner invitations, ceremonies and itinerary, a private dashboard, organizer membership with ceremony-scoped permissions, co-owner collaborative tasks, event-specific task templates, the Guest & Family Directory, event-specific guest invitation links, and RSVP without login. Local QA covers the co-owner task planning, template import, guest directory, invitation and RSVP workflows. The two invitation findings from milestone 13 are addressed in milestone 14. Public-release verification remains open.

The latest feature commit is `6fdc148` (RSVP Without Login and invitation review fixes), following `7d718b2` (Event-specific Guest Invitations), `99f0640` (Guest & Family Directory), `998d96c` (Event-specific Task Templates), `b3a58f4` (Collaborative Tasks), `794b9b1` (Members & Permissions) and `373bed7` (private Wedding Dashboard). Earlier feature commits include `17c65ad` (creation, deletion and restoration), `912b2d8` (co-owner invitations and Gmail delivery), and `8456060` (events and itinerary).

Hosted verification, remote invitation acceptance, independent-inbox signup/reset delivery, a fresh Google callback, timed expiry and administrative revocation remain open. The permissive password policy and remaining authentication review items require attention before public release.

| Feature | Current status | Evidence / commit |
| --- | --- | --- |
| Application scaffold | Complete for the foundation | `9f94d7f` |
| Public homepage and sample workspace | Complete for public presentation; sample data only | `9243f0e` |
| Registration, login, recovery and session renewal | Implemented and locally verified; release checks remain | `b3a100a`, `50de657`, `3818862`; 1 December regression pass |
| Wedding creation and saved details | Complete for local private-draft scope | `17c65ad` |
| Recoverable deletion, restoration, request logs and audit events | Complete for local single-owner scope; no permanent erasure | `17c65ad`; address-release refinement in `373bed7` |
| Partner invitations and second Admin seat | Locally verified; remote acceptance pending | `912b2d8` |
| Co-owner ceremonies and itinerary | Locally verified; broader roles and guest flows pending | `8456060` |
| Private wedding dashboard | Locally verified; deployment pending | `373bed7` |
| Members & Permissions | Implemented locally for organizer membership and ceremony access; delivery/deployment follow-up remains | `794b9b1`; see milestone 9 |
| Collaborative Tasks | Locally verified for co-owners. Deployment and delegated access remain open. | `b3a58f4`, milestone 10 |
| Event-specific Task Templates | Locally verified for co-owners. Hosted verification remains open. | `998d96c`, milestone 11 |
| Guest & Family Directory | Locally verified for co-owners. Hosted verification and delegated access remain open. | `99f0640`, milestone 12 |
| Event-specific Guest Invitations | Locally verified; prior review findings addressed in milestone 14. Hosted verification remains open. | `7d718b2`, milestone 13 |
| RSVP Without Login | Locally verified; source review found no actionable issues. Hosted verification remains open. | `6fdc148`, milestone 14 |

**Earlier dashboard verification:** The recorded 1 December dashboard pass passed all 64 tests with Atlas integration enabled, lint, type checking, whitespace checks and the Webpack production build. Its browser checks included signup/login, wedding creation and recovery, ceremonies, partner status, and dashboard widths of 321, 390 and 1281 CSS pixels. The default Turbopack build stalled and was stopped. This documentation update reconciles existing evidence and commits; it does not represent a new application QA run.

## Scope references

These four documents govern product requirements and implementation contracts. This status file records progress; it does not expand or replace their scope.

- [Product requirements](PRD.docx)
- [System design](System_Design.docx)
- [Database design](Database_Design.docx)
- [API design](API_Design.docx)

Stitch provides the visual reference. Where its mockups suggest features beyond the documented MVP, the four design documents take precedence. Mobile mockups are adapted for responsive browser layouts within the same web application.

## Delivered milestones

### 1. Application scaffold

- **Status:** Complete — application foundation only.
- **Progress recorded:** 19 November 2026; scaffold verified locally on 18 November 2026.
- **Commit:** `9f94d7f` — Scaffold Make My Marriage application.
- **Delivered:** A single Next.js App Router application with TypeScript, Tailwind CSS, and shadcn/ui setup; public homepage route; repository guidance, design documents, and development/check scripts.
- **Verified:** The development server started successfully and the original scaffold homepage returned HTTP 200. Lint and type checking passed. The later homepage production build also verified the application foundation.
- **Boundary:** The scaffold establishes the application structure, not implemented authentication, business modules, database persistence, or tenant authorization.

### 2. Public homepage

- **Status:** Complete — public presentation and sample preview only.
- **Progress recorded:** 19 November 2026.
- **Commit:** `9243f0e` — Build responsive public homepage from Stitch design.
- **Visual reference:** Stitch project `17422732686462823613`, desktop landing-page screen `ca5e10d011f94f77929eb2dc9deebe9a`.
- **Delivered:**
  - Stitch-inspired section layout, forest-green and mint palette, gold accents, and locally hosted Newsreader and Manrope fonts.
  - Hero, wedding dashboard preview, feature explanations, invitation example, planning steps, role descriptions, FAQs, closing section, and footer.
  - Responsive desktop, tablet, and phone-browser layouts.
  - Working Overview, Tasks, and Expenses preview controls using illustrative, read-only data.
  - Smooth in-page navigation with reduced-motion support, collapsible mobile navigation, expandable FAQs, and keyboard focus styling.
  - Separate Sign up and Log in actions in the header and sample-workspace links in the hero.
  - MVP-aligned wording for couple co-ownership, organizer permissions, recorded INR expenses, per-person/event RSVP, and manual invitation sharing.
- **Verified:** `npm run lint`, `npm run typecheck`, and `npm run build` passed. The homepage returned HTTP 200. Browser checks covered preview controls, FAQs, section links, mobile navigation, and responsive widths; no console errors or broken section links were found. Smooth scrolling and section landing positions were checked after the navigation changes. A separate read-only review found no actionable issues.
- **Boundary:** The homepage previews are illustrative and read-only. Account access, wedding creation and co-owner invitations are implemented separately below. RSVP submission, expense exports and private gallery access remain future work; the public previews do not perform those operations.

### 3. Google sign-in and protected My Weddings entry

- **Status:** In progress — implementation and core local journeys verified, including browser-facing session renewal; remaining hosted, provider callback, expiry and revocation checks pending.
- **Progress recorded:** 19 November 2026.
- **Commits:** `b3a100a` — Add Google authentication and protected My Weddings; `50de657` — registration and existing-account feedback; `3818862` — database connection recovery.
- **Visual references:** Stitch Login & Sign Up desktop screen `2a4afe4273454d29b4ac5ad7a9917447` and My Weddings desktop screen `dbc8929e4a604fa2be2ca57ed9430161` in the existing project.
- **Delivered:**
  - Responsive `/login` with Google sign-in, loading/error feedback, and a disabled sign-in state when configuration is missing. Homepage navigation now links to sign-in.
  - Lazy server-side Better Auth configuration using the pinned MongoDB adapter, an explicit trusted origin, database-backed authentication rate limits, and uncached provider session validation.
  - Shared MongoDB connection pool, environment validation, and documented configuration in `.env.example` and [AUTH_SETUP.md](AUTH_SETUP.md).
  - Protected `/weddings` with current-user membership listing, a new-account empty state, sign-out controls, and loading/error boundaries.
  - Better Auth GET/POST handlers at `/api/auth/[...all]`, plus protected read-only `/api/v1/me` and `/api/v1/weddings` endpoints with response envelopes and `no-store` headers.
  - Wedding queries start from the current user's active `weddingMembers` records, preserve the adapter-returned string user ID, and return only wedding summary fields. They do not grant ownership from sign-in.
- **Verified:** 21 automated tests passed for configuration, mocked session-provider delegation without cookie caching, API authentication boundaries, session-derived query scope, safe summary serialization, and protected-page/empty-state behavior. Lint, type checking, and production build passed. Browser checks verified desktop and narrow phone login layouts (320px and 390px), generic error feedback, missing-configuration behavior, homepage sign-in navigation, and anonymous `/weddings` redirection to login; no browser console errors were observed. Actual unauthenticated account API requests returned 401 with `no-store`; the unconfigured auth provider route returned 503.
- **Live verification:** Development settings were copied from `.env.example` into ignored `.env.local`, and the tracked example was restored to safe placeholders. After restarting the server, Atlas connectivity and the unique indexes on user email, session token, and rate-limit key were confirmed. The provider session endpoint returned HTTP 200 with null for an anonymous request. The enabled Google button opened the Google sign-in page. The user completed Google login in Edge; My Weddings showed the signed-in identity and an empty membership list. Reopening the page preserved the session, and an authenticated `/api/v1/weddings` request returned an empty data list. Sign-out returned to login, and a subsequent visit to `/weddings` redirected to login.
- **Verification limit:** Explicit expiry, administrative revocation independent of sign-out, multi-account isolation, and memberships for existing weddings remain unverified against the live database. Automated tests cover mocked session handling and query scope but do not replace these checks. No real wedding data was created during this verification.
- **Review:** A read-only subagent review against `origin/dev` at `f8497da` covered staged, unstaged, and untracked changes. It reported one P2 issue in `src/lib/auth/server.ts`, `getSession`: server-side session reads could extend the database expiry without delivering the refreshed cookie to the browser. No additional actionable findings were reported. The 1 December local regression pass records the fix and renewal test.
- **Follow-up:** Finish the remaining session and account checks in [AUTH_SETUP.md](AUTH_SETUP.md) before marking this milestone complete. Email verification, code-based password recovery, wedding creation, co-owner acceptance and dashboard entry are recorded below. OTP-based login and profile editing remain future increments.

#### Single Google account-entry refinement (superseded)

- **Status:** Implemented locally; full provider round-trip for the revised registration flow is pending.
- **Progress recorded:** 19 November 2026.
- **Delivered:** One homepage account action, Get started, opens `/signup`. The account page contains one Continue with Google button for both new and returning users. The separate Sign in/Create account switching links were removed at the user's request, superseding the earlier two-page refinement. `/login` remains a compatibility redirect to `/signup`; sign-out, protected-page redirects, and provider errors use the single account page. Explanatory copy is kept minimal.
- **Behavior:** The sole Google action explicitly passes `requestSignUp: true`, allowing a new account to be created after Google verification while existing accounts sign in normally. No wedding ownership is granted by authentication. Successful authentication leads to My Weddings.
- **Verified:** 30 automated tests passed, including single-button rendering without circular account links, legacy-login redirects with a safe error flag, protected-page redirects, Google registration intent, provider configuration, and rejection of missing/error/unexpected authorization URLs. Browser checks verified Get started opens `/signup`, the account card has no links to `/login` or itself, and `/login` redirects to `/signup`. The earlier Google-button browser check reached Google's account screen. Lint, type checking, and production build passed for the refinement.
- **Navigation:** The client explicitly navigates to the Google URL returned by Better Auth with SDK automatic redirects disabled. Errors return to the same account page. Google authentication uses the current browser tab rather than a popup.
- **Limit:** The simplified entry page and redirect behavior were tested; a fresh account completing the revised provider callback has not been observed. The live checklist in [AUTH_SETUP.md](AUTH_SETUP.md) covers new and returning accounts using the same action. The earlier session-cookie refresh review finding remains unresolved.

#### Separate Google signup and login (superseded)

- **Status:** Implemented locally. Live callback verification remains pending.
- **Progress recorded:** 21 November 2026.
- **Delivered:** One Sign up and one Log in action on the homepage, with a purpose-specific Google button on each account page. Login uses the existing Google identity and disables implicit signup. Signup allows new accounts. Both require a valid email marked verified by Google. Implicit linking by email is disabled. Signed-out visitors to My Weddings and users signing out return to login.
- **Verified:** Lint, type checking, production build, and 32 automated tests passed. Local HTTP checks confirmed both homepage links, both account pages, successful Google authorization URL responses for both paths, and the anonymous My Weddings redirect to login.
- **Remaining:** Complete the revised Google callbacks with a new and a returning test account, including rejection of an unregistered Google identity on the login path. The session-cookie refresh issue and live expiry and account-isolation checks remain open.

#### Email registration and password or Google login

- **Status:** Implemented locally, with hosted verification pending.
- **Progress recorded:** 21 November 2026.
- **Delivered:** Registration collects a name, email, contact phone with country code, and password. Better Auth requires mailbox verification before issuing a password session. Login accepts the registered password or the matching verified Gmail or Google Workspace identity. Existing Google-linked users can continue to log in. Phone details are omitted from authentication responses.
- **Verified:** An isolated Better Auth integration test exercised registration validation, verification, password rejection, and verified session issuance using a memory database and mocked email delivery. Local HTTP smoke checks verified both forms, Google redirect initiation, and delivery to the local Mailpit inbox.
- **Remaining:** Configure a sender for real inbox delivery before enabling hosted registration, and verify the live Google callback for newly registered and existing users. Phone ownership verification and the existing session-renewal follow-up remain open.

#### Registration validation and password recovery

- **Status:** Implemented locally. Hosted email delivery remains pending.
- **Progress recorded:** 21 November 2026.
- **Delivered:** Separate country code and phone fields are combined for storage. Signup checks email syntax on the client and server, and a new password account needs mailbox verification. The registered mailbox receives an already-member notice for a verified duplicate. Password recovery verifies the six-digit email code before opening the password form and checks it again during reset. Codes expire after five minutes, allow three verification attempts, and are stored hashed. Reset revokes old sessions.
- **Verified:** Automated checks covered malformed email rejection, duplicate notification, the same public response for known and unknown reset emails, invalid and reused code rejection, successful code checking before password replacement, and session revocation. Local smoke checks confirmed the pages no longer link to the test inbox.
- **Local delivery:** Configured a sending-only Resend key in the ignored local environment with Mailpit disabled. The local reset API accepted a request and Resend reported delivery to the authorized test inbox.
- **Password length:** Removed the 12-character minimum from signup and reset. Empty passwords are still rejected and the 128-character maximum remains. The integration test signs up with a one-character password and resets it to a different one-character password.
- **Remaining:** Verify the user-completed password change after real email delivery. Hosted delivery to general recipients still requires a verified sender domain.

#### Existing-account signup feedback

- **Status:** Complete — local duplicate-signup feedback; overall authentication remains in progress.
- **Progress recorded:** 22 November 2026.
- **Delivered:** Signup now rejects an existing email with an explicit already-exists result and shows “An account already exists with this email. Please log in.” with a login link. This applies to verified and unverified accounts and compares email addresses without case sensitivity. It replaces the previous generic check-email response and already-member notification email. New registrations retain email verification. Password recovery continues to use uniform responses for known and unknown addresses.
- **Verification:** All 32 tests passed. The Better Auth integration test covers new registration, verified and unverified duplicate rejection, uppercase duplicate detection, no duplicate session or notification email, and the existing login/recovery flow. Local browser verification confirmed the duplicate message and working login link. Lint, type checking, and the production build passed.
- **Boundary:** The requested signup response intentionally distinguishes existing from new email addresses. Existing mailbox-verification requirements still apply; this change does not sign anyone in.

#### Database connection recovery — 24 November 2026

- **Status:** Complete for the observed local database-access failure and failed-initialization recovery; overall authentication remains in progress.
- **Commit:** `3818862` — Recover authentication after database connection failures; pushed to `origin/dev`.
- **Diagnosis:** Local logs showed MongoDB TLS handshake failures followed by a permanently closed topology. Atlas showed that the current public IP was missing while the two existing IP entries were active. A separate encrypted database connection check reproduced the TLS failure. This is a network-access dependency failure, not a 24-hour authentication allowance.
- **Delivered:** Explicit shared database connection initialization before auth adapter construction, failed-client cleanup, retryable auth initialization on later requests, removal of the driver's ignored `timeoutMS` setting, and a secret-safe `npm run auth:check` diagnostic. No paid service added; TLS certificate validation remains enabled.
- **Verification:** 34 automated tests passed, including failed connection cleanup, concurrent initialization sharing, recovery on a later request, and auth initialization retry. Lint and type checking passed. The default production build hit a Turbopack CSS-worker crash both inside and outside the sandbox; `npm run build -- --webpack` passed. After explicit user approval, the current public IP was added as a non-temporary single-address Atlas rule and showed Active. The encrypted database connection and ping passed. Browser checks confirmed password login with the existing synthetic account, refresh persistence, sign-out, enabled signup, duplicate-account feedback and its login link, and the existing real Google account completing login to My Weddings. Both browser test sessions were signed out. No new accounts were created in this pass. See [login evidence](qa-evidence/auth-restored-2026-11-24.jpg).
- **Review:** A separate read-only reviewer checked staged, unstaged, and untracked changes against `origin/dev` at `50de657d97ea12c15e98ad35703f47f7d7becff8` on 24 November 2026. No actionable regressions were found and `git diff --check` passed. This review did not rerun tests or builds and does not close the earlier authentication findings.
- **Remaining:** Non-temporary IP rules do not cover future ISP/VPN IP changes; a stable network or a local replica set is required to avoid this dependency. General-recipient email delivery, session renewal, and the other existing authentication follow-ups remain open. Newly delivered verification/reset emails were not tested in this pass. No lifetime availability or permanent free-tier guarantee is made.

#### Authentication review findings and disposition

- **Reviewed:** 21 November 2026. Review covered tracked changes and new authentication files in the working tree. Dispositions below include the recorded 1 December follow-up; historical QA sections retain their original verification context.
- **P1, public release:** Signup and recovery accept one-character passwords. Local tests intentionally exercise this policy. Require a stronger minimum before hosted password authentication and plan recovery for accounts already using very short passwords.
- **P2, session renewal — locally resolved:** The 1 December fix separates read-only server authorization from browser-facing renewal on organizer navigation/focus. A time-shifted regression verified the replacement cookie across the renewal interval. Timed expiry and administrative revocation checks remain open.
- **P2, recovery delivery:** Reset requests are rate-limited by source IP and route. Add a recipient-level cooldown so requests from multiple sources cannot flood one inbox or supersede a code while the member is entering it.
- **P2, hosted sender configuration:** The test sender satisfies the app's delivery configuration check even on the hosted runtime. It can send only to the Resend account inbox. Validate the hosted sender configuration and verify delivery to a separate test address before publishing signup and reset.

### Local QA pass — 21 November 2026

- **Status:** Authentication remains in progress; local verification coverage expanded. No application fixes were made during this testing pass.
- **Verified:** Browser registration and email-link verification using temporary synthetic local email capture, verified password login with uppercase email, duplicate-member notification, existing Google login and cancellation/retry, My Weddings empty state, reload persistence, sign-out and protected-page redirects. Live API checks covered anonymous/forged-cookie rejection, invalid-origin rejection, registration validation, code replacement/reuse, password replacement on a disposable account, and revocation of a session issued before that reset. A fresh reset message was confirmed in the connected Gmail inbox.
- **Finding:** New registration using a Gmail alias under the original Resend configuration showed the check-email notice, but verification delivery failed on the server and no Gmail message was found. General-recipient delivery remains blocked by sender configuration. Synthetic capture verifies application flow, not external delivery.
- **Checks:** 32 tests passed; lint, type checking, and production build passed. Original local environment restored byte-for-byte, temporary email sink stopped, and browser sessions signed out. Two test registrations remain in the development database with no wedding memberships.
- **Limits:** Hosted flows, Google/password linking, timed expiry, independent OTP attempt exhaustion, session renewal, populated account isolation, manual reset confirmation, and exact 320/390-pixel coverage remain unverified in this pass. See [the detailed QA report](QA_REPORT_2026-11-21.md) for case-level outcomes, screenshot evidence, release findings, and remaining coverage.

### 4. Create a Wedding — initial private draft

- **Status:** Complete for locally verified initial draft creation; the broader wedding onboarding milestone remains in progress. Delivered in `17c65ad`.
- **Progress recorded:** 24 November 2026.
- **Design:** User authorized implementation after confirming the existing Stitch UI. Retrieved **Create Wedding & Onboarding (Desktop)**, screen `e125743f9bbe48e0bd7d9abb2b1c1f32` in project `17422732686462823613`, including HTML and screenshot through the Stitch connector. The screen depicts the Celebrations step of a larger wizard. Its stepper, two-column form/live preview layout, Newsreader/Manrope typography, mint/forest palette and gold accents were adapted to Couple Details → Wedding Details → Review & Create. See [source and scope notes](CREATE_WEDDING.md) and [retrieved HTML](design/create-wedding-stitch.html).
- **Delivered:**
  - My Weddings links to protected `/weddings/new`. The three-step form retains inputs when navigating backward, generates an editable unique slug, validates names/date/timezone/role, previews actual inputs, and provides review/edit and duplicate-address recovery.
  - `POST /api/v1/weddings` derives the creator from the validated session, enforces origin/JSON/body-size checks and strict field validation, and returns a private `201` response with Location. Unknown ownership/role fields are rejected.
  - One MongoDB transaction creates the wedding, initial active Admin seat, unpublished website, zero INR budget, simulated free plan, zero storage counters and a creation audit event. Indexes enforce unique slugs, membership, owner seats and one settings record per wedding. Failed initialization can retry; there is no partial-write fallback for standalone MongoDB.
  - Membership-scoped My Weddings listing, protected `/weddings/[weddingId]`, and `GET /api/v1/weddings/[weddingId]`. Non-members receive no private summary; the API conceals the resource with 404. Dates display in the saved wedding timezone.
- **Verification:** 45 standard tests passed; the opt-in MongoDB integration test passed separately. Tests cover invalid/privileged fields, origin and authentication boundaries, JSON/body limits, timezone and daylight-saving dates, transaction rollback under a simulated later-write failure, concurrent live slug uniqueness, the complete persisted record bundle, and owner/outsider isolation using synthetic identities. The live integration test cleaned up its records. Lint and type checking passed. `npm run build` reproduced the known Turbopack CSS-worker crash; `npm run build -- --webpack` passed. Browser checks verified step transitions, input retention through review edits, live preview, invalid-timezone feedback, saving, refresh persistence and the membership card in My Weddings. See [UI evidence](qa-evidence/create-wedding-stitch-2026-11-24.png).
- **Additional browser checks:** Duplicate-address submission returned to Wedding Details with all entries preserved and clear conflict feedback. The disposable browser-created wedding and related records were removed after verifying its exact ID, slug and QA-account ownership; the QA account returned to zero weddings. Sign-out completed, and signed-out `/weddings/new` redirected to login. Desktop visual layout was inspected; exact mobile breakpoint verification remains a follow-up.
- **Boundary at initial delivery:** The initial form implemented the minimal documented create-wedding API fields, not all of FR-02. Location was added in the refinement below. Co-owner invitations/acceptance, cover media, ceremonies, full dashboard and public website publishing remain follow-ups. Media quotas initialize to zero until uploads and free limits are implemented; no paid billing is enabled. Hosted testing, broader role/revocation scenarios and mutation abuse controls still need release verification. The existing authentication/session/email limitations remain open.

#### Wedding onboarding details — 24 November 2026

- **Status:** Complete for locally verified details capture; hosted verification remains open. Delivered in `17c65ad`.
- **Delivered:** Retained Couple Details → Wedding Details → Review & Create. Wedding Details now collects date, city/location, optional wedding title and description, then timezone and website address. Location may be left blank while plans are undecided. The user subsequently requested removal of the name-based suggestions and hashtag field; both were removed from the form, preview, review, validation, writes and detail response. Review and private workspace show the saved details. The website address label and help explain that it reserves a unique URL name for a future unpublished website.
- **Contract:** Added optional `location`, `title` and `description` fields to validated creation, transactional persistence and membership-protected detail reads. Existing records and callers remain compatible. Increased the JSON limit to 16 KiB for descriptions and Unicode text; documented bounds and the additive contract extension in [CREATE_WEDDING.md](CREATE_WEDDING.md).
- **Fix:** Trim timezone input consistently during conversion and preview formatting so trailing whitespace cannot crash the unsaved form.
- **Verification:** Earlier refinement: 48 tests, lint, type checking and Webpack build passed; the default build stalled and was stopped. After removing suggestions/hashtags: 47 tests passed, including rejection of the removed API field, remaining optional-field bounds/normalization, API forwarding and protected detail serialization, transaction persistence, and timezone whitespace. Lint and type checking passed. The Webpack build passed on retry after an initial EPERM creating a generated output directory; the directory was confirmed writable. Browser and live-database verification remain pending. The opt-in live database test was skipped.
- **Follow-up verification, 24–25 November:** A fresh browser account completed the simplified form with date, location, optional title and multiline description. Review edits retained inputs; invalid timezone feedback and whitespace recovery worked. The saved details survived browser refresh and deletion/restoration. See [the current QA report](QA_REPORT_2026-11-25.md).
- **Limits:** Hosted testing and the earlier milestone limitations remain open. Earlier creation screenshot evidence represents the previous form; the current QA report links updated workspace evidence.

### 5. Recoverable wedding deletion and request logging

- **Status:** Complete for the locally verified single-owner development scope. Delivered in `17c65ad`; broader retention, co-owner consent and production release work remain open.
- **Progress recorded:** 25 November 2026; implementation and QA began on 24 November.
- **Delivered:** Owners can delete from the wedding card or workspace using an exact-address confirmation. The transaction retains the wedding with deletion markers, unpublishes the site and appends an audit event. Deleted weddings disappear from active lists and detail access. The deleting active Admin can restore from `/weddings/deleted`; restoration preserves contents and never republishes. Managers/outsiders cannot mutate the lifecycle, and multi-owner deletion is blocked pending a shared-consent workflow. As of the 1 December refinement in `373bed7`, deletion releases the website address. Restoration reuses it if available or requires a replacement when claimed; see [the lifecycle contract](WEDDING_LIFECYCLE.md).
- **Logging:** All implemented application API handlers and Better Auth GET/POST handlers emit safe server request metadata and persist `requestLogs` with a verified 30-day TTL. Creation/deletion/restoration append `auditEvents`. Passwords, codes, cookies, tokens, raw URLs and bodies are excluded. Logging failures preserve the application response and emit a safe console diagnostic. See [the lifecycle and logging contract](WEDDING_LIFECYCLE.md).
- **Verification:** 56 standard tests, the opt-in Atlas integration test, lint, type checking and the Webpack production build passed. Browser tests covered delete/cancel/incorrect confirmation, blocked deleted-detail access and successful restoration. Live API checks covered anonymous and cross-account access, origin checks, identity injection, typed confirmation and reserved slug collisions. A fresh synthetic customer registered, verified email using local capture, logged in, created/refreshed/deleted/restored a wedding, and logged in after a live API password reset that revoked the old session. Targeted 320px/1280px workspace checks passed. Full cases and limits are in [QA_REPORT_2026-11-25.md](QA_REPORT_2026-11-25.md).
- **Database and Compass:** Opened **Make My Marriage — site database** against the site's configured Atlas database, `make_my_marriage_dev`, and refreshed its overview so `requestLogs` appears. The user changed networks during QA; after explicit authorization, only Atlas's current single-IP rule was added. Atlas showed Active, and a fresh TLS connection and ping passed. Direct inspection verified the browser fixture's four lifecycle events and 40 safe request-log records at that point.
- **Cleanup:** Temporary loopback synthetic email capture was stopped and the site restarted with its normal saved environment. Saved Resend configuration remained present and Mailpit disabled. The temporary runner files were removed. The browser session was signed out, its viewport override reset, and signed-out `/weddings/new` redirected to login. Two synthetic QA accounts and one recoverable deleted QA wedding remain for traceability; existing user weddings were untouched.
- **Limits:** This is recoverable deletion, not permanent erasure. Purging, data retention, shared owner consent and media cleanup remain separate policy and implementation work. General-recipient delivery with the existing test sender, session renewal/expiry, Google linking, hosted testing and prior authentication findings remain open. Future public-IP changes can require another Atlas access-list update.

**Website address release · 1 December 2026.** Deleting a wedding now unpublishes its site and frees the address for reuse. Recovering the wedding uses its original address if available or asks for a replacement if another wedding claimed it. The Atlas integration test verified release, reuse, conflict handling, restore with a new address, and reuse of addresses on older deleted records. [Wedding lifecycle](WEDDING_LIFECYCLE.md)

#### Wedding review fixes — 25 November 2026

- **Delivered:** Request-log persistence now runs after the HTTP response. The versioned `npm run db:setup` command provisions wedding constraints and the 30-day request-log TTL outside request handling. Wedding creation checks the unique slug index before writing. The form, suggestions and create API cap new slugs at 60 characters. Existing slugs remain usable for deletion and restoration.
- **Verified:** 57 standard tests passed. Database setup and the opt-in Atlas transaction, isolation, and delete/restore integration test passed. A fresh local HTTP check verified signed-out denial, password sign-in, the 60/61-character boundary, duplicate rejection, invalid delete confirmation, hidden deleted detail, restoration, and persistence of the request log correlated to the creation response. The disposable wedding was removed and the QA account signed out.
- **Open:** General-recipient signup verification still requires an authorized sender and external-inbox verification. Hosted deployment and other authentication follow-ups remain open.
- **Build checks:** Lint, type checking, and the Webpack production build passed. The default Turbopack build reproduced the existing CSS-worker failure.

### Fresh manual readiness check — 25 November 2026

- **Status:** In progress for general-customer readiness; wedding feature checks passed, but the whole website is not marked complete. This QA pass did not initiate a commit or push. Feature commit `17c65ad` appeared concurrently and was verified on remote `origin/dev`; the latest QA findings remain uncommitted.
- **Verified:** A fresh browser pass covered registration/login validation, uppercase email login, optional wedding fields, Unicode and literal HTML-like names, date/timezone/slug errors, duplicate-address recovery, review edits, refresh persistence, delete/cancel/restore, signed-out protection, 320/390/1280px workspace widths and an existing Google account's full login callback. 25 explicit browser assertions and 45 live API edge-case checks passed. The current automated suite passed 57 tests; the live database integration test and production build were not rerun in this pass.
- **Blocking normal customer flow:** The configured Resend test sender could not deliver verification to the new synthetic address or a reset code to the verified synthetic account. The UI still showed check-email/code-entry feedback, and the new customer could not complete verification. General-recipient sender configuration and real independent-inbox delivery must be verified before onboarding/recovery can be marked complete.
- **Scope and cleanup:** No application code was changed by the tester. The user chose to retain the restored browser test wedding and the new unverified test account after automatic review blocked permanent cleanup. Existing user weddings were untouched; test sessions were signed out and normal saved email settings remained in use. Shared working-tree logging/setup edits were preserved. See [the fresh manual pass and case table](QA_REPORT_2026-11-25.md#fresh-manual-readiness-pass--25-november-2026).

### 6. Partner invitations — 25 November 2026

**Status: In progress for release.** Commit `912b2d8`. Implemented the desktop and mobile Invite Your Partner designs and recipient acceptance in the private wedding flow. From the wedding summary, an Admin can send, resend, correct or cancel an invitation and see whether the other seat is filled. Links expire after seven days. The web flow keeps the token in the email link fragment and uses request bodies for review and acceptance. MongoDB stores its keyed hash. A transaction consumes the invitation and assigns the vacant bride or groom Admin seat to the matching verified account. The existing multi-owner deletion guard remains enforced.

**Verification.** Lint, type checking, 57 standard tests and the production build passed. Invitation indexes were provisioned. A separate Atlas integration test with simulated email verified wrong-account and unverified-account denial, cancellation, expiry, send cooldown, failed delivery and retry, concurrent acceptance, the resulting membership and the shared deletion guard. Local HTTP checks returned 200 for the recipient page and 401 for an anonymous recipient API request. A follow-up pass ran 61 standard tests and the Atlas integration test successfully. In Brave, a signed-out recipient opened a synthetic invitation, logged in with the matching verified account, returned to the invitation, accepted it, and reached the private workspace as the second co-owner. The organizer view showed Partner joined and the used link was rejected. MongoDB confirmed two active Admins, one accepted invitation, and one acceptance audit event. The disposable test wedding and invitation were removed and the test account signed out.

**Email delivery.** Gmail SMTP authentication passed, and a real invitation appeared in Gmail Sent. The user confirmed the recipient received it. Its `localhost` URL prevented access from her device. Remote verification requires a reachable deployment and a new invitation using that URL. Real signup verification and password reset delivery through the configured sender still need independent testing.

**Review fixes, 25 November 2026.** Invitation sign-in can continue in a second tab of the same browser for up to one hour after opening the link, and the password reset links preserve invitation mode. Added the documented Admin list and revoke routes, account and recipient send limits backed by MongoDB, and transactional audit events for cancellation and replacement. Wedding setup now points users to the existing invitation feature. Run `npm run db:setup` to provision the expiry index when setting up another environment.

**Regression checks.** In Brave, a synthetic invitation remained available from a second tab opened at the verification destination, after visiting the password reset page and returning to login. The verified test account accepted and reached the private workspace as the second co-owner. Live HTTP checks verified invitation listing, revocation, repeat revocation rejection and one corresponding audit event. Atlas integration verified the wedding lifecycle, tenant boundaries, invitation expiry, cancellation, replacement audit, cooldown and simultaneous acceptance. The browser and API fixtures were removed. Actual OTP delivery during this pass, remote acceptance and the full signed-in mobile layout matrix remain open.

### 7. Wedding Events & Itinerary · 25 November 2026

**Status:** Locally verified; broader event permissions and hosted verification remain open. **Commit:** `8456060`.

The initial co-owner planning flow is implemented locally using the desktop itinerary and ceremony editor from Stitch, with a single-column mobile layout. Both owners can create custom ceremonies, update times and logistics, and change event status. Scheduled ceremonies form the day-by-day itinerary in the wedding timezone. Events default to invitation-only. Concurrent edits from the editor use a version check.

Lint, type checking, 63 standard tests and the production build passed. The separate Atlas integration test verified ordering, edits by the second owner, preservation of omitted fields, stale-version rejection, cancelled-event filtering and denial to an unrelated account. In Brave, a co-owner created a custom ceremony, edited its name, refreshed to confirm persistence and cancelled it. The ceremony remained accessible in the event list and disappeared from the scheduled itinerary. Live HTTP checks covered signed-out denial, end-before-start validation, stale edits and cancellation. Guest itineraries, linked participants and delegated manager access belong to the later guest and permissions flows. Dedicated mobile visual verification remains open.

### 8. Private Wedding Dashboard · 30 November 2026

**In progress for release.** Commit `373bed7`. The existing wedding workspace now shows the wedding date and countdown in its saved timezone, partner invitation status, and up to four future scheduled ceremonies. Co-owners can open the itinerary, add a ceremony, or manage their partner invitation. The responsive view adapts the desktop and mobile Admin Wedding Dashboard screens from Stitch. The authenticated dashboard endpoint returns wedding data only to active members, with the planning panels restricted to Admins.

Lint, type checking, the production build, 63 standard tests, and the separate Atlas integration test passed at initial delivery. The Atlas test covered the local wedding date boundary, joined status, upcoming ceremony filtering, cancellation visibility for the second co-owner, and unrelated-account denial. The 1 December pass below covers signed-in and signed-out browser checks. Production deployment remains pending. Task, finance, and RSVP panels depend on their respective modules.

#### Local regression pass · 1 December 2026

In Brave, verified signup, duplicate-account feedback for an uppercase address, the captured verification link, password login, keyboard date entry, wedding address conflict recovery, wizard save and refresh, dashboard countdown and ceremony links, editing and cancelling a ceremony, joined partner status, sign-out and signed-out redirection. The signed-in dashboard fit at measured viewport widths of 321, 390 and 1281 CSS pixels. The live Atlas and HTTP checks covered membership isolation, invalid ceremony times, stale edits, deleted-dashboard access, address reuse and restore conflicts, wrong-account and reused invitations, co-owner deletion protection, password reset and revocation of the old session. Email was captured locally. Two synthetic accounts and three weddings were removed.

Fixed the wizard preview crash during partial-year entry and prevented interactive form submissions before browser initialization. Ceremony submissions no longer fall back to putting form fields in the URL. Signed-in organizer pages renew sessions through the browser-facing Better Auth endpoint on navigation or focus, while server authorization reads avoid refreshing cookies. A time-shifted regression test passed across the renewal interval and verified the replacement cookie. Hosted verification, independent-inbox Gmail delivery for signup and reset, a fresh live Google callback, and timed session expiry and administrative revocation remain open.

The final suite passed all 64 tests with the Atlas integration enabled. Lint, type checking, `git diff --check` and the Webpack production build passed. The default Turbopack build stalled and was stopped.

### 9. Members & Permissions — 1 December 2026

- **Status:** In progress for release — organizer membership and ceremony permissions implemented and verified locally. Commit: `794b9b1`.
- **Design:** Reused Stitch **Team & Permissions (Desktop)**, screen `de875852b04d4a31b2fe27ec5d69397c` in project `17422732686462823613`. Adapted its co-owner cards, organizer roster, scope inspector, pending invitations and activity list for responsive browsers. Copy is simplified. Escrow, smart contracts, dual signatures, vendor contracts, fixed seat limits and other out-of-scope mockup claims are excluded.
- **Delivered:** Co-owners open Team & Permissions from the private dashboard. They can invite an organizer by name/email with an optional relationship/title, grant view or view/edit access to all ceremonies or selected ceremonies, review/resend/correct/cancel invitations, change permissions and confirm revocation. An invitation expires after seven days and can be accepted only by the matching verified account. The existing invitation sign-in/signup continuation is shared with co-owner invitations; accepted organizers receive selected access rather than an Admin seat. Reinviting a removed organizer safely reuses their membership.
- **Server enforcement:** Owner-only member list and mutation routes; strict allowlisted ceremony grants; same-wedding event validation; version checks for stale permission changes; HMAC token storage; transactional acceptance/grants/revocation and audit events; database-backed actor/recipient send limits. Ceremony lists, detail reads, itinerary and edits enforce current grants on the server. Event-specific access cannot create ceremonies, read another event, grant permissions or revoke a co-owner. Wedding-wide edit access can create ceremonies. Revocation removes grants and blocks subsequent organizer requests. The unique grant index is provisioned by `npm run db:setup` and was installed in the development database.
- **Verification:** All 71 tests across 18 files passed with Atlas integration enabled. Atlas exercised wrong-account/unverified acceptance denial, cancellation, concurrent acceptance, foreign-wedding grant rejection, filtered reads and itinerary, view-only edit denial, scoped editing, stale permission updates, owner-seat protection, revocation, re-invitation, wedding-wide creation, failed email delivery/replacement, resend cooldown and expiry. Browser checks with two synthetic accounts verified signed-out invitation continuation, organizer acceptance, view-only itinerary hiding the other ceremony and edit/add controls, owner-only team-page denial, saved permissions after refresh, granted ceremony editing, revocation confirmation/cancellation and access denial after revocation. Team page widths of 320, 390 and 1280 CSS pixels showed no horizontal overflow; the invitation dialog also fit at 390px. Test users signed out and the browser fixtures were removed. No real invitation email was sent in this pass.
- **Checks:** Lint and type checking passed during implementation. The Webpack production build passed; the default Turbopack build stalled and was stopped. `git diff --check` also passed. See [the feature contract](MEMBERS_PERMISSIONS.md) for supported grants and endpoints.
- **Limits:** Grant controls currently cover the working ceremony/itinerary module (`events.view`, `events.edit`). Tasks, finance, guest/invitation management and media permissions will be integrated with those modules; they are not available controls or working functionality in this increment. Actual organizer-email inbox delivery, remote acceptance and production verification remain pending. Existing authentication release findings remain open.

**Follow-up QA · 1 December 2026.** Fixed conflicting organizer and co-owner invitations to the same address. Fixed invitation continuation on fast sign-in and when opening a new link on the same page. The permission editor now shows inherited ceremony access. In Brave, tested invitations with no grants, resend cooldown, the wrong and matching recipients, used links, filtered view and edit access, organizer search, grant persistence, owner-only team-page denial, revocation confirmation and removal, and the public sample and FAQs. The team layout fit at measured widths of 321, 390 and 1281 CSS pixels. The live regression also checked cross-wedding grants, protected endpoints, duplicate signup, password reset and old-session revocation, wedding delete/restore, and co-owner acceptance. Email stayed in the local capture. The three QA accounts and two QA weddings were removed.

Final checks passed for all 71 tests with Atlas enabled, lint, type checking, the Webpack production build, and `git diff --check`.

### 10. Collaborative Tasks · 1 December 2026

**Status:** In progress for release. The co-owner task workflow is locally verified. **Commit:** `b3a58f4`.

The co-owner Task Planner adapts the Stitch Task Planner and Create / Edit Task & Comments screens. Co-owners can create and edit wedding-wide and ceremony tasks, assign active co-owners, set priorities and deadlines, and post comments. The board groups by status and filters by ceremony and assignee. The private dashboard shows overdue and upcoming deadlines. Writes validate the wedding scope and reject stale task versions.

**Recorded implementation QA · 1 December 2026.** In Brave, both co-owners created or edited tasks and posted attributed comments. Verified blank title validation, Unicode and multiline text, literal HTML-like text, both assignees, wedding-wide and ceremony tasks, combined filters, overdue deadlines, and persistence after reload. Completing a task moved it to Done and removed it from the dashboard deadlines. A stale save from another tab was rejected with the unsaved draft preserved. The board and editor fit at measured widths of 321, 390 and 1304 CSS pixels. Signed-out navigation redirected to login, and an organizer with ceremony access could not open the task page. Live HTTP checks also covered invalid dates, duplicate and disallowed assignees, cross-wedding IDs, blank and oversized comments, and omitted fields on partial updates.

Fixed task and comment submissions before the browser initializes, kept task saving disabled until the saved version loads, and made the board and its selectors use the same validated filters from shared links. Test accounts and weddings were removed. Milestone 11 records the template workflow. Deployment, delegated task permissions, subtasks and attachments remain open. Run `npm run db:setup` to provision task and comment indexes in each deployment environment.

**Recorded implementation checks:** All 71 tests passed with Atlas integration enabled. Lint, type checking, the Webpack production build and `git diff --check` passed. These checks were not rerun during the source review below.

**Code review · 1 December 2026.** An independent read-only review of the changes against `794b9b1`, including staged, unstaged and untracked files, found no actionable issues. The review covered Collaborative Tasks authorization, assignees, ceremony scope, partial updates, version conflicts, comments, filters, deadlines, dashboard summaries and indexes, plus the implemented authentication, wedding lifecycle, invitation, organizer-permission and ceremony flows. `git diff --check` passed. This was source inspection only: tests, lint, type checking, builds, browser QA and Atlas verification were not rerun. The prior QA evidence above remains separate; deployment and public-release verification remain open.

### 11. Event-specific Task Templates · 1 December 2026

**In progress for release.** The co-owner Task Templates library adapts the existing desktop Stitch screen into responsive checklist cards and a preview form. It offers six starter checklists and private custom templates. Co-owners choose a ceremony, select and rename items, and add them to the Task Planner with deadlines relative to the ceremony start. Imported tasks can be edited independently. Reapplication adds only previously unimported items and preserves existing work.

The template routes use the same co-owner authorization as Collaborative Tasks. The development template and import indexes are provisioned. Run `npm run db:setup` in the target environment before deployment. Delegated task permissions and hosted verification remain open.

**Local QA · 1 December 2026.** In Brave, verified all six starter checklists, filtering and preview, selective import and renaming, blank and over-limit custom templates, no-ceremony behavior, cancelled-ceremony exclusion, edited task persistence, exact and partial reapplication, ceremony filtering, and a second co-owner importing the same custom template into another ceremony. The template remained private to its wedding. Signed-out access redirected to login, and an organizer with ceremony access was denied. The preview fit at measured widths of 321, 390 and 1281 CSS pixels. Live HTTP and Atlas checks covered duplicate or unknown items, invalid overrides and request keys, cancelled and foreign ceremonies, request-key replay, conflicting payloads and concurrent deduplication. The disposable accounts and weddings were removed.

Fixed a deadline shifted to the previous date across daylight saving time. New imports use calendar days in the wedding timezone. If the target clock time is skipped, it shifts forward by the clock change. A zero-day deadline uses the exact ceremony start, and reapplication preserves existing tasks. Custom template validation now explains the one-to-twenty item limit. All 73 tests passed with Atlas integration enabled. Lint, type checking, the Webpack production build and `git diff --check` passed.

**Code review and verification · 1 December 2026.** Reviewed tracked and untracked Task Templates changes against `b3a58f4`. Fixed one request-key isolation issue: template-import outcomes and their unique index now include the authenticated actor, as required by the API design. Co-owners can independently reuse a key without conflicting or receiving each other’s stored result; per-ceremony source deduplication still prevents duplicate tasks. An Atlas regression verifies the same key with different co-owner payloads, plus replay/conflict checks for the original actor. The development indexes were updated. All 73 tests with Atlas enabled, lint, type checking, the Webpack production build and `git diff --check` passed. No other actionable findings remain from this review. Browser QA was not rerun in this review; the earlier recorded evidence and hosted-verification limitations remain separate.

### 12. Guest & Family Directory · 1 December 2026

**In progress for release.** Commit: `99f0640`. The co-owner directory adapts the Guest Management and Guest & Family Details designs from Stitch. Co-owners can create and edit individual guests and households, select a primary contact, search and filter the roster, and choose ceremony eligibility for each guest. Shared contact details or matching names produce a warning. Archiving a household keeps its guests as individuals. Removing a guest revokes their ceremony eligibility.

Guest records and notes are scoped to the private wedding workspace. The development indexes are provisioned. Delegated guest permissions, invitation delivery, RSVP and hosted verification remain pending. Run `npm run db:setup` in the target environment before deployment.

Implementation verification recorded 72 passing standard tests and a passing Atlas integration test. That Atlas run covered a household with four distinct guest records, individual eligibility, shared-contact warnings, rejection of cross-wedding references, Organizer and outsider denial, stale edits, household archiving and guest eligibility revocation.

**Local QA · 1 December 2026.** In Brave, verified the empty directory, Unicode family names, literal HTML-like notes, email normalization, shared-contact warnings, case-insensitive search combined with ceremony filtering, and distinct eligibility for two family members. Moving the primary contact cleared the family’s primary-contact selection. Archiving preserved guests and their ceremony eligibility as individuals. Removing a guest hid the record and cleared the duplicate warning on the remaining guest. Signed-out access redirected to login. The directory fit at measured widths of 321, 390 and 1304 CSS pixels, with horizontal scrolling confined to the roster table at narrow widths.

Fixed the roster label for retained eligibility on cancelled ceremonies and replaced raw phone-validation output with a country-code hint. Both fixes were retested in Brave. The save control remains disabled until successful navigation completes. Live HTTP checks rejected blank names, invalid phone numbers, cancelled and foreign ceremonies, cross-wedding family and primary-contact references, and stale edits. Atlas confirmed that the guest removed in Brave had revoked eligibility. The disposable account, weddings and directory records were removed.

In the follow-up pass, 72 standard tests, lint, type checking, the Webpack production build and `git diff --check` passed. The full Atlas integration test timed out on both attempts. The targeted directory checks against Atlas passed.

**Code review and verification · 1 December 2026.** An independent read-only review of all staged, unstaged and untracked directory changes against `998d96c` found no actionable issues. It covered tenant authorization, household lifecycle, ceremony eligibility, schemas, UI, indexes and integration additions against the design contracts. Lint, type checking and all 72 standard tests passed. The full Atlas integration test passed when rerun with network access after the sandboxed attempt failed during initial wedding creation and timed out in cleanup. The Webpack production build and `git diff --check` passed. The default Turbopack build stalled and was stopped; the sandboxed Webpack attempt hit an output-directory permission error, and its rerun outside the sandbox passed. Browser QA was not rerun; the earlier browser evidence and hosted-verification limitations remain separate.

### 13. Event-specific Guest Invitations · 1 December 2026

**In progress for release.** Commit: `7d718b2`. The organizer list and builder adapt the Invitations and Invitation Builder screens from Stitch. The guest view adapts the Personalized Digital Invitation mobile screen. Co-owners can issue a link for an individual or selected household members, choose ceremonies and an expiry, preview each guest’s itinerary, add a personal message, and revoke the link. The builder shows the link at creation for copying or manual WhatsApp sharing.

Each link snapshots exact guest–ceremony pairs and checks them against current eligibility whenever opened. The share token is stored only as a keyed hash. The guest view excludes contact details and internal notes. The next milestone covers RSVP submission and the invitation review fixes. Analytics, delegated invitation permissions and hosted verification remain open.

**Local QA · 1 December 2026.** In Brave, verified the empty list, household eligibility preview, ineligible members and cancelled ceremonies, single-ceremony creation, signed-out guest access, literal personalization, invalid links, cancellation of the revoke prompt, and denial to a newly opened revoked link. Household members appeared only on their own ceremony cards, and private directory information stayed out of the guest response. The guest layout fit at measured widths of 344, 413 and 1304 CSS pixels. The WhatsApp share link was checked locally without opening WhatsApp. Fixed missing ceremony end times and verified the complete range in Brave.

Live HTTP and Atlas checks verified expired links, invalid and duplicate selections, request replay without redisclosing the token, conflicting requests, hashed token storage and current eligibility narrowing without expanding the original scope. Development index provisioning succeeded on retry. All 74 tests passed with Atlas integration enabled. Lint, type checking, the Webpack production build and `git diff --check` passed. The disposable account, wedding and invitation records were removed.

**Code review and verification · 1 December 2026.** Independent source review of staged, unstaged and untracked invitation changes against `0129703` found two open issues. In `src/modules/guests/invitations.ts`, guest resolution filters ceremony status but not visibility, so changing an invited ceremony to `managersOnly` still exposes its schedule and location through the guest link; enforce guest-visible visibility during resolution and invitation creation. In `src/modules/guests/invitations-http.ts`, anonymous token lookups have no shared IP-based throttle before opening database transactions; add the guest/token endpoint limits required by the API and system designs. These findings were open at the time of this review; milestone 14 records their fixes and subsequent verification. Public-release verification remains open.

The review pass passed lint, type checking, 73 standard tests, the separate Atlas integration test (74 tests total), the Webpack production build (`npm run build -- --webpack`) and `git diff --check`. Webpack was used because of the previously observed Turbopack stall; the default build was not rerun in this pass. Browser QA was not rerun. The user subsequently requested committing and pushing the reviewed implementation with these findings recorded.

### 14. RSVP Without Login · 2 December 2026

**In progress for release.** Commit: `6fdc148`. Retrieved the Event-Specific Guest RSVP Form and RSVP Confirmation mobile designs from Stitch. The private guest link now opens ceremony cards with individual attendance choices, response progress, and a confirmation screen with the saved responses. Guests can save a partial response and return through the same link. Editing closes at the earlier of link expiry, ceremony start, or any earlier cutoff stored for the ceremony. Marking a ceremony completed also closes it.

The signed-out API validates only guest–ceremony pairs present on the original link with current wedding, guest, and ceremony eligibility. Concurrent changes use response versions. A transaction writes current responses and their change history together, and repeat submissions of the current answer avoid duplicate history. Invitation creation and resolution now exclude organizer-only ceremonies. MongoDB-backed throttles protect guest link lookup and RSVP submission across app instances. These changes address the two findings in milestone 13.

**Local verification.** The signed-out browser flow saved different responses for two household members, loaded the saved responses on reopening the link, and saved an edit. The form and confirmation fit at a 390-pixel viewport. Targeted HTTP and development Atlas checks verified atomic rejection of ineligible pairs, cutoff enforcement, concurrent edit conflicts, retry deduplication, expiry, revocation and rate limiting. Lint, type checking, 73 standard tests, the Webpack production build, and `git diff --check` passed. The default Turbopack build stalled and was stopped. The broader Atlas integration suite timed out, and its synthetic records and the targeted browser fixture were removed.

The development indexes were provisioned. Run `npm run db:setup` in the target environment before rollout to create the response, history and rate-limit indexes. Organizer RSVP analytics, hosted verification, and deployment remain open.

**Follow-up manual QA · 2 December 2026.** In Brave, verified partial saves, reload persistence, all three attendance choices, independent household responses, and a stale-tab edit that could not overwrite the newer answer. Verified completed ceremonies and a cutoff that passed while the form was open. Fixed progress treating closed unanswered ceremonies as pending. The confirmation showed two of two for the answerable pairs, and the closed card showed “Closed without response.” Reloading after a late save preserved the previous answer and removed edit controls. The confirmation fit at 321, 390 and 1281 CSS pixels. Expired and revoked writes were denied, and the revoked link showed as unavailable in Brave. Confirmed two current responses and three history entries directly in Atlas before deleting the disposable records. The public homepage sample smoke check and all 74 tests with Atlas integration enabled passed. Lint, type checking, and `git diff --check` passed. The Webpack production build generated its build ID and prerender manifest.

**Code review · 2 December 2026.** Independent read-only review of all staged, unstaged and untracked RSVP changes against `9cdea89` found no actionable introduced defects. Reviewed original guest–ceremony scope, current eligibility and visibility, expiry/revocation, cutoffs, partial submissions, response versions, retry deduplication, transactional history, shared throttling, routes, indexes and UI behavior. The reviewer confirmed that organizer-only ceremony exclusion and guest/token throttling address both findings from milestone 13. Lint, type checking, 73 standard tests, the separate Atlas integration test (74 tests total), the Webpack production build and `git diff --check` passed in this review pass. Browser QA and the default Turbopack build were not rerun. Hosted verification remains open. The documented Vercel deployment supplies the trusted client IP; other hosts currently share an `unknown` IP throttle bucket and need a trusted-proxy configuration before use.

## Agreed feature workflow

Confirmed by the user on 24 November 2026: identify the next feature, discuss and agree its scope and flows, create its UI design in Google Stitch, review and approve that design, then implement it in the website. Do not begin feature implementation before the planning and Stitch design steps are approved. The user subsequently authorized Create a Wedding implementation using the existing Stitch design. Apply the same workflow to future increments.

## Remaining work

Verify guest invitation links and RSVP, remote co-owner acceptance, task planning and template workflows on a reachable deployment. Milestone 9 records working organizer permissions for ceremonies. Guest invitation itineraries are implemented locally, and broader guest itinerary and delegated permission requirements remain pending. The design documents govern implementation scope and sequencing.

- Public-release authentication follow-ups: stronger password minimum, recipient-level reset cooldown, hosted sender validation and independent-inbox delivery, fresh Google callback/linking checks, timed session expiry and administrative revocation. Account/profile checks and development-only OTP login requirements remain separate work.
- Broader wedding setup (cover media) and additional server-enforced permissions. Initial creation, location/title/description capture, membership listing and private summary access are implemented locally.
- Broader guest itineraries, linked event participants and delegated task access. Delegated organizer ceremony and itinerary access is implemented.
- Persisted budgets, expenses, reports, and authorized exports.
- Delegated guest and invitation access, organizer RSVP analytics.
- Wedding website editing and publication.
- Private media uploads, gallery verification, and authorized album access.
- Remaining PWA, operational, release, and hosting requirements.

## How to maintain this file

For each major feature, add a milestone with its name, status, date, delivered scope, verification evidence, and limitations or follow-up work. Include a commit reference when one exists; never invent a pending commit hash.

Use **Not started**, **In progress**, **Blocked**, or **Complete**, and qualify completion with the actual scope. If work is blocked, record the specific blocker and what is needed to resolve it. Keep this summary and the remaining-work list consistent with the milestones. Preserve earlier completed milestones and update an existing entry when refining that same feature rather than duplicating it.

Record actual checks and outcomes, including incomplete verification. Do not treat a visual mockup, sample interaction, or planned feature as a completed backend workflow. Never include credentials, private guest data, or temporary signed URLs.
