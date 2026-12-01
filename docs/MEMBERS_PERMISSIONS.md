# Members & Permissions

Implemented locally on 1 December 2026 against PRD FR-03, the System Design Manager invitation/policy flows, Database Design `weddingMembers`, `memberPermissions`, `memberInvites`, and the API Design member-management catalog. This increment enables organizer membership and permissions for the implemented ceremony module. It does not implement tasks, finance, guest management or media.

## UI and flow

Open a wedding dashboard, then **Team & Permissions**. The source is Stitch project `17422732686462823613`, **Team & Permissions (Desktop)** screen `de875852b04d4a31b2fe27ec5d69397c`. The responsive page reuses its co-owner cards, organizer roster, scope inspector, pending invitations and recent activity. Mockup escrow, smart contracts, dual signatures, vendor workflows and invented seat limits are excluded.

Either active co-owner can invite an organizer with a name, email, optional relationship/title and selected ceremony access. The email opens the existing `/partner-invitation` entry, which now reviews both co-owner and organizer invitations. Sign-in, registration, email verification and recovery preserve invitation continuation. An organizer invitation never grants an Admin seat.

The recipient must sign in with the matching verified email, review the invitation and accept. The token is carried in the link fragment and then sent in a request body. Only its keyed hash is stored in MongoDB. Tokens expire after seven days and acceptance is single-use. Cancelling or replacing an invitation invalidates the old link. Removed organizers can be invited again; acceptance reactivates the existing membership and replaces its grants.

One address can have only one unexpired pending invitation per wedding. To switch between an organizer invitation and a co-owner invitation, cancel the pending invitation first. The sign-in and signup links appear after the browser has saved the invitation for continuation. Opening another invitation on the same page updates the review.

## Supported grants

| Permission | Wedding scope | Event scope |
| --- | --- | --- |
| `events.view` | Read every ceremony and the current itinerary | Read only the selected ceremony and its itinerary entry |
| `events.edit` | Edit/cancel any ceremony and create new ceremonies | Edit/cancel only the selected existing ceremony |

Editing requires a corresponding view grant, either wedding-wide or for that event. The UI offers No access, View, and View & edit. An all-ceremonies grant also applies to future ceremonies. An event grant never implies wedding-wide access. Lists and itinerary queries filter by current grants; direct ceremony requests recheck scope. Existing ceremony version checks still apply.

Individual grants are additive. When a ceremony has no individual grant, the selector shows any access it inherits from All ceremonies.

Only the two supported permission keys are accepted. `members.manage`, Admin promotion, unknown fields, unknown scopes, duplicate grants and event IDs from other weddings are rejected. Co-owners retain equal Admin access and cannot be revoked through the organizer endpoint. Organizers cannot list the team, invite members or change any grants.

## HTTP additions

Application responses use the existing envelopes and `no-store` headers. Mutation requests require a valid session, the configured same Origin, JSON and the existing bounded body reader. Tenant and role checks run on the server.

- `GET /api/v1/weddings/{weddingId}/members`: owner-only team panel, including active members, pending organizer invitations and the latest 15 relevant audit events.
- `POST /api/v1/weddings/{weddingId}/member-invites`: existing co-owner contract remains supported. Organizer input is `{ role: "manager", name, email, title?, grants, replaceId? }`. `replaceId` is used to resend or correct a pending invitation. Grants are a non-empty array, capped at 100 entries.
- `GET /api/v1/weddings/{weddingId}/member-invites`: now includes pending organizer invitations alongside any pending co-owner invitation.
- `POST /api/v1/weddings/{weddingId}/member-invites/{inviteId}/revoke`: cancels either invitation type, with owner-only authorization.
- `POST /api/v1/member-invites/recipient`: existing `{ token, action: "review" | "accept" }` contract now supports both roles.
- `PUT /api/v1/weddings/{weddingId}/members/{memberId}/permissions`: `{ expectedVersion, grants }` replaces an active organizer's grants. Empty grants remove ceremony access while retaining membership. Stale versions return 409.
- `POST /api/v1/weddings/{weddingId}/members/{memberId}/revoke`: `{ expectedVersion }` removes an active organizer and deletes their grants. It cannot target a co-owner. Stale versions return 409.

Each grant is `{ permissionKey, scopeType: "wedding" }` or `{ permissionKey, scopeType: "event", scopeEventId }`. These additive fields reconcile the API catalog with the database's explicit event scopes and optimistic concurrency requirement.

## Persistence and delivery

Run `npm run db:setup` in each environment to install the unique compound index on `{ weddingId, memberId, permissionKey, scopeType, scopeEventId }` in `memberPermissions`. Existing membership and invitation indexes remain in use; invitation history has no TTL deletion.

Acceptance, permission replacement and revocation run transactionally and append audit events. Wedding-document writes serialize membership mutations with ceremony writes and lifecycle changes. Authorization is evaluated from current records on each request, so a removed organizer cannot make a subsequent authorized request. Data already displayed in a browser cannot be retroactively removed without another request.

Invitation sends use the existing configured email provider and expose failed delivery for retry/cancellation. Organizer send limits are 10 per actor and 5 per recipient per hourly window; replacement has a one-minute cooldown. Limits are stored in the existing TTL-backed send-counter collection. No new environment variables are required. Request logs and email-delivery diagnostics must not include invitation tokens or secrets.

## Verification and limits

All 71 automated tests passed with Atlas integration enabled. Coverage includes grant validation, HTTP authentication/Origin boundaries, wrong-account and unverified invitation denial, cancellation and expiry, delivery failure and retry, simultaneous acceptance, foreign-wedding scopes, filtered reads, view-only denial, scoped edits, wedding-wide creation, stale permission updates, co-owner protection, revocation and re-invitation.

Browser checks used disposable accounts and a synthetic invitation without sending email: signed-out continuation, acceptance, filtered view-only itinerary, permission save/refresh, granted editing, owner-only team access, confirmed revocation, denied access afterward, and signed-out protection. Responsive checks covered 320, 390 and 1280 CSS pixels, plus the invitation dialog. Fixtures were removed and sessions signed out.

Lint, type checking and the Webpack production build passed. The default Turbopack build stalled and was stopped. Independent-inbox organizer email delivery, remote invitation acceptance, production verification and the earlier authentication release findings remain open. See [project status](PROJECT_STATUS.md).
