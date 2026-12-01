# Make My Marriage

Make My Marriage is a responsive web application for planning Indian weddings. It uses a single Next.js App Router application with TypeScript, Tailwind CSS, shadcn/ui, Better Auth, and MongoDB.

## Implemented features

Current as of **1 December 2026**. These features have been implemented and verified locally; the application is still in development.

- **Public homepage:** Stitch-inspired responsive design, smooth section navigation, FAQs, mobile navigation, and interactive sample workspace previews.
- **Accounts:** Email/password registration with mailbox verification, separate signup and login pages, Google login, duplicate-account feedback, email-code password recovery, sign-out, and protected organizer pages. Browser-facing session renewal is implemented.
- **My Weddings and onboarding:** Membership-scoped wedding lists and a three-step creation wizard with couple details, date, timezone, location, optional title/description, website address, live preview, and review/edit before saving a private draft.
- **Wedding recovery:** Confirmed, recoverable deletion for single-owner weddings. Deletion releases the website address; restoration handles address conflicts and leaves the site unpublished. Shared-owner deletion is blocked pending a consent workflow.
- **Partner invitations:** Send, resend, correct, and cancel invitations; a matching verified account can accept the vacant co-owner Admin seat. Invitations expire after seven days. Gmail SMTP delivery is supported.
- **Members & Permissions:** Co-owners invite organizers, grant ceremony view/edit access across the wedding or for selected ceremonies, update permissions, and revoke access. Invitations require the matching verified account; organizer reads and edits are scoped on the server.
- **Ceremonies and itinerary:** Co-owners can create, edit, and cancel ceremonies with times and logistics. Scheduled ceremonies appear by day in the wedding timezone; version checks reject stale edits.
- **Private dashboard:** Wedding details, timezone-aware countdown, partner status, and up to four upcoming scheduled ceremonies with links to planning actions.
- **Backend foundation:** Server-enforced membership and role checks, transactional wedding initialization and lifecycle changes, audit events, safe API request logging, database indexes, and connection diagnostics.

The homepage previews use illustrative, read-only data. Tasks, finance, RSVP, guest management, website publication, and private galleries are not implemented backend workflows. Creating a wedding initializes supporting records; it does not deliver those modules.

See [project status](docs/PROJECT_STATUS.md) for milestone commits, verification evidence, and remaining work. Hosted testing, remote invitation acceptance, independent-inbox signup/reset delivery, and remaining authentication release checks are pending. The current permissive password policy requires strengthening before public release.

## Local development

Use Node.js 24 LTS and npm. The public homepage requires no environment variables. Accounts and private workspaces require MongoDB Atlas or a local replica set, Better Auth settings, and Google OAuth configuration. Signup, password recovery, and invitations also need email delivery. Follow [the local authentication setup](docs/AUTH_SETUP.md).

```sh
npm ci
```

Copy `.env.example` to `.env.local`, fill in the required values, then initialize the database indexes and start the app:

```sh
npm run db:setup
npm run dev
```

Open [localhost:3000](http://localhost:3000).

Keep secrets only in the ignored `.env.local`; `.env.example` is a template. Run `npm run auth:check` to diagnose configuration and encrypted database connectivity without printing secrets.

## Verification

```sh
npm run lint
npm run typecheck
npm run test
npm run build
```

Run `npm start` after a production build to serve it locally.

The latest Members & Permissions verification passed 71 tests with the opt-in Atlas integration test enabled. Standard `npm run test` skips that live-database test unless `RUN_DATABASE_TESTS=true`; use only a dedicated development database. See [project status](docs/PROJECT_STATUS.md) for the recorded browser and database checks.

The default Turbopack build has encountered a CSS-worker failure or stall locally. The latest recorded production build passed with `npm run build -- --webpack`.

## Project layout

- `src/app/` contains the App Router: `(public)` for the homepage, `(auth)` for account and partner-invitation entry, and `(organizer)` for protected wedding lists, onboarding, dashboards, invitations, and events. `(guest)` is reserved for future guest invitation and gallery flows.
- `src/app/api/auth/[...all]/` hosts Better Auth. `src/app/api/v1/` hosts account, wedding, lifecycle, dashboard, ceremony/itinerary, and co-owner invitation endpoints.
- `src/modules/weddings/` contains wedding creation, membership reads, recovery, co-owner/organizer invitations, permission management, and dashboard composition. `src/modules/planning/` contains ceremony and itinerary logic.
- `src/lib/` holds authentication, MongoDB connection reuse, validation, and HTTP infrastructure. `src/lib/permissions/` enforces wedding scope and roles on the server.
- `scripts/` contains database setup and authentication diagnostics; `tests/` contains automated checks, including the opt-in database integration test.
- `docs/` contains the authoritative [PRD](docs/PRD.docx), [system design](docs/System_Design.docx), [database design](docs/Database_Design.docx), and [API design](docs/API_Design.docx), plus implementation and QA notes.
- `docs/PROJECT_STATUS.md` tracks implementation progress and verification limits.

## Development workflow

Build one feature at a time: agree its scope and flows, create and approve the Stitch design, implement within the four design documents, verify it, and update the project status. This is one modular monolith, not separate mobile and web applications.
