# إحياء — a mentor for Dr. Hassan Abbas Zaki's students

An Arabic-first, installable web app where students and readers of
Dr. Hassan Abbas Zaki can have short mentoring sessions grounded in his
works. Free to use, supported by donations. Owned jointly by Tamer Zanaty
and إحياء (a planned offshoot of مؤسسة الدكتور حسن عباس زكي للتنمية).
First version: his students in Egypt, text only.

> "إحياء" is a working name until the association approves one.

The mentor's behaviour comes from Tamer's skill (`content/mentor/`); the product
spec it was built against is `docs/spec/product-spec.md`, and the differences are
listed in its "Reconciliation" notes below.

**Before any real student uses it, finish [docs/LAUNCH-CHECKLIST.md](docs/LAUNCH-CHECKLIST.md).**

## What it does

| | |
|---|---|
| Sessions | Text only. The interface is simple Modern Standard Arabic; the mentor answers in the student's language and register (MSA or Egyptian, or English). One question or reflection per turn, streamed. The mentor writes the opening itself. Controls: end and summarise, ask me something else, pause, language. |
| Closing card | Seven parts: objective, what became clear, decisions, next steps, wisdom for the road, for next time, farewell. Save as PDF or email to yourself. The student can correct it before leaving. |
| Proposals | Commitments, reminders, reviews and "later" items the mentor suggests appear as confirm chips; nothing is saved until the student taps تأكيد. |
| Reminders | Push or email, plus a calendar file (.ics). Weekly review on the day the student picks; evening review (محاسبة النفس). |
| History | Kept for the life of the account with explicit consent at onboarding; the student can see and delete any session. |
| Quality | Every mentor turn is checked: more than one question, quotes not found in `sayings.md`, speaking as Dr. Hassan, safety hits. Shown in the console's الجودة tab, by prompt version. |
| Safety | A Haiku pre-check on each student message (keyword fallback if it fails) adds support contacts and a safety note to the turn. "Report this answer" on every reply. |
| Saying of the day | Imported from `sayings.md` as drafts; a reviewer approves each before it shows. |
| Reviewer console | Reported answers, quality flags, sayings library (draft → approved → retired). |
| Privacy | Nickname + email only; content encrypted at rest; export everything; delete everything. |

Screenshots: [docs/screenshots](docs/screenshots).

## Run it locally

Needs Node 22+ and Postgres 16.

```bash
npm ci
cp .env.example .env.local
npm run keys:generate        # paste the printed values into .env.local
npm run db:migrate
npm run sayings:import       # his sayings from sayings.md, as drafts for review
npm run dev                  # http://localhost:3000
```

With `MAIL_TRANSPORT=console` the sign-in link appears on the login page.
With `MENTOR_PROVIDER=mock` the mentor gives scripted replies (try «أريد حكمة»,
«سألتزم», «ذكّرني», or the end-session button), so no API key is needed.
For the real mentor set `MENTOR_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`.

## Checks

```bash
npm run lint && npm run typecheck
npm test                     # unit + integration (in-memory Postgres), 79 tests
npm run build && npm run test:e2e   # browser tests against a production build
EVAL_CONFIRM=yes npm run eval        # 52 hard questions against the real model (costs money)
EVAL_CONFIRM=yes npm run eval:spec   # the spec's 8 scenarios with a simulated mentee (costs money)
```

Both write transcripts and scores to `evals/results/` for the reviewer. Run them after
any change to `content/mentor/` (the prompt version is stored on every session).
Run one category with `EVAL_ONLY=crisis` or one case with `EVAL_ONLY=fiqh-2`.

## Deploy

Any Node host with Postgres works. Two options are ready:

- **Vercel**: `vercel.json` sets a once-a-minute cron for reminders (needs a
  Pro plan; Hobby allows daily crons only). Vercel sends `CRON_SECRET` as a bearer token.
- **Docker**: `docker build -t ihyaa .` (standalone output, non-root, health check).
  Call `GET /api/cron/reminders` with `Authorization: Bearer $CRON_SECRET` every minute
  from any scheduler.

Run `npm run db:migrate` against the production database before each release.
Production refuses to start with the mock mentor, console mail, or no `CRON_SECRET`.

## Where things are

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The mentor's instructions are in
`content/mentor/` (Tamer's skill, verbatim, plus the app adapter `APP.md`; bump `VERSION` when editing), safety contacts in `content/safety.ts`,
review questions in `content/evening-review.ts`, onboarding disclosures in
`content/disclosures.ts`.

## Reconciliation with the product spec

Built against `docs/spec/product-spec.md`, with these deliberate differences:

- Stack: Next.js + Postgres + own magic-link auth (already built and tested) instead of Supabase; ownership checks live in every query, and content is field-encrypted.
- Models: `claude-sonnet-5-5` for sessions, `claude-haiku-5-5` for the safety pre-check (both configurable).
- Quotes: the mentor quotes inline from `sayings.md`, checked automatically after each turn; the earlier database quote tools were removed.
- Added `refer_to_support`, so the model can show verified contacts.
- The session stays open after the closing card, so the student can correct it.
- Interface in MSA (not Egyptian); the mentor still follows the student's register.
- Deferred: prayer-time reminders, calendar sync, several journeys per student, editing next steps, a full English interface (the toggle changes the mentor's language only), voice (phase 2), and opt-in mentor access to a student's journey.
