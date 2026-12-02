# Make My Marriage

Make My Marriage is a responsive web application for planning Indian weddings. It uses a single Next.js App Router application with TypeScript, Tailwind CSS, shadcn/ui, Better Auth, and MongoDB.

**[Open the live app](https://make-my-marriage-brown.vercel.app/)** · **[How to use Make My Marriage](docs/HOW_TO_USE.md)**

## Implemented features

The app is hosted on Vercel. See the [project status](docs/PROJECT_STATUS.md) for local verification and the production checks still in progress.

- **Public homepage:** Stitch-inspired responsive design, smooth section navigation, FAQs, mobile navigation, and interactive sample workspace previews.
- **Accounts:** Email/password registration with mailbox verification, separate signup and login pages, Google login, duplicate-account feedback, email-code password recovery, sign-out, and protected organizer pages. Browser-facing session renewal is implemented.
- **My Weddings and onboarding:** Membership-scoped wedding lists and a three-step creation wizard with couple details, date, timezone, location, optional title/description, website address, live preview, and review/edit before saving a private draft.
- **Wedding recovery:** Confirmed, recoverable deletion for single-owner weddings. Deletion releases the website address; restoration handles address conflicts and leaves the site unpublished. Shared-owner deletion is blocked pending a consent workflow.
- **Partner invitations:** Send, resend, correct, and cancel invitations; a matching verified account can accept the vacant co-owner Admin seat. Invitations expire after seven days. Gmail SMTP delivery is supported.
- **Members & Permissions:** Co-owners invite organizers, grant ceremony view/edit access across the wedding or for selected ceremonies, update permissions, and revoke access. Invitations require the matching verified account; organizer reads and edits are scoped on the server.
- **Ceremonies and itinerary:** Co-owners can create, edit, and cancel ceremonies with times and logistics. Scheduled ceremonies appear by day in the wedding timezone; version checks reject stale edits.
- **Private dashboard:** Wedding details, timezone-aware countdown, partner status, and up to four upcoming scheduled ceremonies with links to planning actions.
- **Collaborative planning:** A task planner with assignees, due dates, status, comments, and importable ceremony templates.
- **Guests, invitations, and RSVP:** A guest and family directory, revocable event-specific invitation links, account-free guest RSVPs, and per-ceremony attendance analytics.
- **Budget and expenses:** A shared INR budget, expense ledger, filtered reports, and CSV export.
- **Wedding website:** Save and preview a private draft, publish approved content and public ceremonies at a shareable address, and take the site offline from the editor.
- **Private photo albums:** Create ceremony albums, assign uploaders, choose the audience, and grant guest access by email code. Real uploads and gallery access require configured private storage and working email delivery. Live end-to-end gallery verification is pending.
- **Backend foundation:** Server-enforced membership and role checks, transactional wedding initialization and lifecycle changes, audit events, safe API request logging, database indexes, and connection diagnostics.

The homepage previews use illustrative, read-only data.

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

The latest recorded verification passed 86 tests with development Atlas enabled. Standard `npm run test` skips the database integration tests unless `RUN_DATABASE_TESTS=true`. Use a dedicated development database. See [project status](docs/PROJECT_STATUS.md) for the recorded browser and database checks.

The default Turbopack build has encountered a CSS-worker failure or stall locally. The latest recorded production build passed with `npm run build -- --webpack`.

## Project layout

- `src/app/` contains the public homepage and published wedding websites, account and partner-invitation entry, protected wedding workspaces, and guest invitation and gallery flows.
- `src/app/api/auth/[...all]/` hosts Better Auth. `src/app/api/v1/` hosts the application endpoints.
- `src/modules/` contains domain logic for weddings, planning, finance, guests, wedding sites, and media.
- `src/lib/` holds authentication, MongoDB connection reuse, validation, and HTTP infrastructure. `src/lib/permissions/` enforces wedding scope and roles on the server.
- `scripts/` contains database setup and authentication diagnostics; `tests/` contains automated checks, including the opt-in database integration test.
- `docs/` contains the authoritative [PRD](docs/PRD.docx), [system design](docs/System_Design.docx), [database design](docs/Database_Design.docx), and [API design](docs/API_Design.docx), plus implementation and QA notes.
- `docs/PROJECT_STATUS.md` tracks implementation progress and verification limits.

## Development workflow

Build one feature at a time: agree its scope and flows, create and approve the Stitch design, implement within the four design documents, verify it, and update the project status. This is one modular monolith, not separate mobile and web applications.
