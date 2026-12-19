# maewsave (แมวอ้วนเฮง)

Bilingual (TH/EN) mobile-first iOS Standalone PWA for personal finance tracking, virtual wallets, credit card billing-cycle reconciliation, AI quick entry, and smart recurring bill management.

## Key Features

- **Passwordless Invite-Only Auth & Passkey (Face ID):** Google OAuth (`select_account`), 6-digit Email OTP with bidirectional account linking, WebAuthn Passkey / Face ID, atomic single/multi-use invite codes (`#invite=` fragment), DB-backed rate limiting, and a SQL-managed Super Admin invite portal (`/admin/invites`).
- **Core Ledger, Virtual Wallets & Triage (Tab 1):** Integer satang (minor-unit) accounting across Bank/Cash, Credit Card (statement & due cycles), and E-Wallet accounts; `INCOME`, `EXPENSE`, `REFUND` (split-bill / expense offset), and `TRANSFER` (zero double-counting); 13 bilingual starter categories; instant search, category/wallet filters, prominent uncategorized highlighting, and 1-tap `Save & Next` categorization inside a tactile Bottom Sheet.
- **AI Quick Input & RAM-Only Statement Reconciliation:** Text and slip-image quick entry (JPG/PNG/WebP/HEIC with client-side compression and Optimistic Save) plus `/reconcile` supporting `.csv`, password-protected `.pdf`, and up to 6 overlapping screenshots processed strictly in RAM with 1-to-1 ±3-day matching.
- **Smart Recurring Bills & iOS Web Push (Tab 2):** Monthly and yearly `AUTO_CHARGE` and `MANUAL_PAY` schedules with non-retroactive price updates, a monthly recurring burn summary, 1-tap `[Mark as Paid]`, daily Vercel Cron reminders, and iOS Standalone PWA Web Push notifications.
- **Mobile-First iOS PWA Experience:** Bilingual TH/EN switching (`next-intl`), Light/Dark/System themes (`next-themes`) with Deep Emerald Jade accents, safe-area inset handling, `tabular-nums` financial formatting, swipe-to-dismiss Bottom Sheets, and offline-ready PWA manifest/icons.

## Tech Stack

- **Framework:** Next.js 16 (App Router) · React 19 · TypeScript (`strict: true`)
- **Styling & Motion:** Tailwind CSS v4 (semantic CSS tokens) · `next-themes` · `framer-motion` · `lucide-react`
- **i18n:** `next-intl` (Thai & English, cookie/preference-based)
- **Database & Auth:** Neon PostgreSQL (`drizzle-orm/neon-http`) · Drizzle Kit · Better Auth · `@better-auth/passkey` · Zod
- **AI, Parsing & Notifications:** Gemini Structured Output · `unpdf` · `web-push` · `nodemailer`
- **Testing & Quality:** Vitest · Playwright · ESLint · GitHub Actions CI · CodeQL · Gitleaks

## Getting Started

### Prerequisites

- Node.js `22+` and `npm`
- A Neon PostgreSQL database (`DATABASE_URL`)
- Google OAuth credentials and/or SMTP credentials for Email OTP (local development supports `EMAIL_TRANSPORT=log`)

### 1. Install Dependencies

```bash
npm ci
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your required values (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and OAuth/SMTP settings):

```bash
cp .env.example .env.local
```

Optional integrations in `.env.example`:
- **AI Quick Input & Statement Parsing:** `GEMINI_API_KEY`, `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`)
- **iOS PWA Web Push:** `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
- **Recurring & Cleanup Cron:** `CRON_SECRET`
- **Passkey / Face ID (WebAuthn):** `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGIN`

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
| `npm run test:e2e` | Run Playwright mobile E2E test suite |
| `npm run security:pentest` | Run automated HTTP/DAST security probe script |
| `npm run db:generate` | Generate Drizzle SQL migrations |
| `npm run db:migrate` | Apply Drizzle migrations to `DATABASE_URL` |
| `npm run db:check` | Verify Drizzle schema and migration consistency |
| `npm run invite` | Create a one-time or multi-use invite code via CLI |
| `npm run icons:generate` | Regenerate PWA PNG icons from `public/icon.svg` |

## Documentation

- [Product Requirements](docs/PRD.md)
- [Architecture Specification](docs/ARCHITECTURE.md)
- [Design System](docs/DESIGN.md)
- [Development Roadmap](docs/ROADMAP.md)
- [Changelog](CHANGELOG.md)
