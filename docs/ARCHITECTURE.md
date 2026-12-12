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
content/                 everything a non-engineer edits: mentor skill (MENTOR.md, references, APP.md, VERSION), safety contacts, questions, disclosures
docs/spec/               the product spec the app was built against
drizzle/                 SQL migrations
tests/                   unit, integration (PGlite), e2e (Playwright)
evals/                   52 hard questions, 8 spec scenarios (simulated mentee), runners
```

## A mentor turn

`POST /api/chat/:id` with `{text}`, `{start: true}` or `{control: "end"|"other"}` → `runTurn`
(src/server/mentor/engine.ts):

1. Take a 3-minute turn lock on the conversation; enforce the daily message cap.
2. Safety pre-check of the student's text (Haiku; keyword fallback). A hit adds a safety
   note, a support card and a `safety_hit` flag.
3. Load history (decrypted). On the first message add a `<context>` block: profile and
   preferences, last closing card, open commitments with due dates, practice backlog,
   review agenda, today in the student's time zone. Later turns carry `<app_note>`s:
   session start, the student's control, decisions on proposals, language change.
4. System prompt = `MENTOR.md` + the four references + `APP.md` (src/server/mentor/prompt.ts),
   cached 1 h; its version (VERSION + sha256 prefix) is stored on the conversation.
   Claude streams (adaptive thinking, server-side refusal fallback) as NDJSON.
5. Tools, validated with zod: `update_session_state`, `record_commitment`,
   `schedule_reminder`, `add_practice_backlog`, `schedule_review` (saved as *proposed*,
   shown as confirm chips), `refer_to_support`, `close_session` (seven-part card). Up to 6 rounds.
6. Quality checks on each mentor text (src/server/mentor/quality.ts) write `quality_flags`.
7. Each assistant message and its tool results are stored in one transaction, encrypted.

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
