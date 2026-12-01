# maewsave (แมวอ้วนเฮง)

Bilingual (TH/EN) mobile-first iOS Standalone PWA for personal finance tracking, virtual wallets, credit card billing-cycle reconciliation, and smart recurring bill management.

## Key Features

- **Passwordless Invite-Only Authentication:** Google OAuth (`select_account`) and 6-digit Email OTP with bidirectional account linking, atomic single/multi-use invite codes (`#invite=` fragment), DB-backed rate limiting, and SQL-managed Super Admin invite management (`/admin/invites`).
- **Core Ledger & Virtual Wallets (Tab 1):** Track `INCOME`, `EXPENSE`, and `TRANSFER` records in integer satang (minor units) across Bank/Cash, Credit Card (with statement day & due date cycles), and E-Wallet accounts without double-counting credit card repayments.
- **Mobile-First iOS PWA Experience:** Bilingual TH/EN switching (`next-intl`), Light/Dark/System themes (`next-themes`) with Deep Emerald Jade brand accents, safe-area inset handling, `tabular-nums` financial formatting, swipe-to-dismiss Bottom Sheets, and offline-ready PWA manifest/icons.
- **Planned Milestones:** Smart Recurring Bills & iOS Web Push reminders (Phase 2), AI Quick Input & RAM-only Statement Reconciliation (Phase 3), and Passkey/E2E Hardening (Phase 4). See [docs/ROADMAP.md](docs/ROADMAP.md).

## Tech Stack

- **Framework:** Next.js 16 (App Router) · React 19 · TypeScript (`strict: true`)
- **Styling & Motion:** Tailwind CSS v4 (semantic CSS tokens) · `next-themes` · `framer-motion` · `lucide-react`
- **i18n:** `next-intl` (Thai & English, cookie/preference-based)
- **Database & Auth:** Neon PostgreSQL (`drizzle-orm/neon-http`) · Drizzle Kit · Better Auth · Zod
- **Testing & Quality:** Vitest · ESLint · GitHub Actions CI · CodeQL · Gitleaks

## Getting Started

### Prerequisites

- Node.js `22+` and `npm`
- A Neon PostgreSQL database (`DATABASE_URL`)
- Google OAuth credentials and/or SMTP credentials for Email OTP (local dev supports `EMAIL_TRANSPORT=log`)

### 1. Install Dependencies

```bash
npm ci
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

### 3. Run Database Migrations

```bash
npm run db:migrate
```

### 4. Generate Your First Bootstrap Invite Code

```bash
npm run invite -- --label "Owner Bootstrap" --days 7 --max-uses 1
```

Open the printed `/sign-in#invite=<CODE>` URL to create your account, then grant Super Admin access via Neon SQL Editor using the SQL snippet printed by the script.

### 5. Start the Development Server

```bash
npm run dev
```

Visit `http://localhost:3000`.

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server |
| `npm run typecheck` | Run Next.js typegen and TypeScript check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint |
| `npm run test` | Run Vitest unit and integration test suite |
| `npm run db:generate` | Generate Drizzle SQL migrations |
| `npm run db:migrate` | Apply Drizzle migrations to `DATABASE_URL` |
| `npm run invite` | Create a one-time or multi-use invite code via CLI |
| `npm run icons:generate` | Regenerate PWA PNG icons from `public/icon.svg` |

## Documentation

- [Product Requirements](docs/PRD.md)
- [Architecture Specification](docs/ARCHITECTURE.md)
- [Design System](docs/DESIGN.md)
- [Development Roadmap](docs/ROADMAP.md)
- [Changelog](CHANGELOG.md)
