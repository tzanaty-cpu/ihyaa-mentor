# Architecture

Next.js 16 (App Router) + React 19 + TypeScript (strict), Tailwind v4,
Postgres via Drizzle, Claude via `@anthropic-ai/sdk`. One deployable unit.

```
src/
  proxy.ts               per-request CSP nonce, security headers
  app/
    (public)/            landing, login, verify, about, privacy, terms
    onboarding/          disclosures + consent, nickname, 18+, Egypt, install
    (app)/               signed-in screens: home, chat, cards, reminders, review, settings, donate, console
    actions/             server actions (all input validated with zod)
    api/                 chat stream, push subscribe, cron, health, export
  server/                server-only code (never imported by client components)
    env.ts               validated configuration, production guards
    security/            AES-256-GCM field encryption, rate limits
    auth/                magic links, database sessions
    mentor/              prompt, tools, model adapter, engine, session close
    content/             Quran text, approved sayings, Arabic normalisation
    reminders/           schedule, web push, cron sender
    services/            cards, commitments, reviews, account, reports
  lib/                   types and pure helpers shared with the client
  components/            UI
content/                 everything a non-engineer edits: prompt, references, safety contacts, questions, disclosures
drizzle/                 SQL migrations
tests/                   unit, integration (PGlite), e2e (Playwright)
evals/                   50 hard questions + runner
```

## A mentor turn

`POST /api/chat/:id` → `runTurn` (src/server/mentor/engine.ts):

1. Take a 3-minute turn lock on the conversation (one turn at a time, even across tabs).
2. Enforce the daily message cap.
3. Load history (decrypted). On the first message, prepend a `<context>` block:
   nickname, today's date in Cairo, last session's "bring next time", open commitments.
4. Call Claude (streaming, adaptive thinking, effort `medium`, system prompt cached 1 h,
   server-side refusal fallback). Text streams to the browser as NDJSON.
5. If Claude calls tools, validate input with zod and run them:
   `find_saying`/`cite_saying` (approved sayings only), `quote_quran` (verified text, ≤5 verses),
   `refer_to_support`, `close_session` (writes the card and commitments). Loop, up to 6 rounds.
6. Store each assistant message and its tool results in one transaction, encrypted.
   A refusal is shown as a notice and never replayed to the model.

The model is behind a `MentorModel` interface; `mock-model.ts` drives tests and local dev.

## Data protection

- Message content, cards, commitments, reminder labels, review answers and report
  excerpts are encrypted per field (AES-256-GCM, key id in the ciphertext, owner id as
  associated data, so a row copied to another user will not decrypt). Keys rotate by
  putting a new key first in `DATA_ENCRYPTION_KEYS`.
- Login tokens and session tokens are stored as SHA-256 hashes only. IPs are hashed.
- Logs never contain message content, emails or tokens (pino redaction).
- Deleting an account cascades to every row the person owns.
- Chats are not used to train models (Anthropic API terms) and are not readable by
  reviewers except an answer the student chose to report.

## Security headers

Nonce-based CSP with `strict-dynamic`, `frame-ancestors 'none'`, HSTS, nosniff,
COOP, strict referrer policy. API writes check `Origin`. The cron endpoint requires
`CRON_SECRET` (constant-time compare).
