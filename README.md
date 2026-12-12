# رفيق — a mentor for Dr. Hassan Abbas Zaki's students

An Arabic-first, installable web app where students and readers of
Dr. Hassan Abbas Zaki can have short mentoring sessions grounded in his
works. Free to use, supported by donations. Owned jointly by Tamer Zanaty
and إحياء (a planned offshoot of مؤسسة الدكتور حسن عباس زكي للتنمية).
First version: his students in Egypt, text only.

> "رفيق" is a working name until the association approves one.

**Before any real student uses it, finish [docs/LAUNCH-CHECKLIST.md](docs/LAUNCH-CHECKLIST.md).**

## What it does

| | |
|---|---|
| Sessions | Chat in Egyptian Arabic, one question at a time, streamed. Quran verses come from a verified text (never the model's memory); sayings come only from reviewer-approved entries, always with their book. |
| Session card | Each session closes with a card: what you came with, what became clear, decisions, next steps. |
| Commitments → reminders | Each next step becomes a commitment; one tap turns it into a push reminder. |
| Reviews | Evening review (محاسبة النفس) and a weekly review on the day the student picks. |
| Saying of the day | From approved sayings, with its book. |
| Safety | Crisis, health, fiqh and family referrals with phone numbers; "report this answer" on every reply. |
| Reviewer console | Reported answers, and the sayings library (draft → approved → retired). |
| Privacy | Nickname + email only; chats encrypted at rest; export everything; delete everything. |

Screenshots: [docs/screenshots](docs/screenshots).

## Run it locally

Needs Node 22+ and Postgres 16.

```bash
npm ci
cp .env.example .env.local
npm run keys:generate        # paste the printed values into .env.local
npm run db:migrate
npm run db:seed              # placeholder sayings, clearly marked as not his words
npm run dev                  # http://localhost:3000
```

With `MAIL_TRANSPORT=console` the sign-in link appears on the login page.
With `MENTOR_PROVIDER=mock` the mentor gives scripted replies (try «ذكرني بآية»,
«عايز حكمة عن الصبر», «يلا نختم»), so no API key is needed.
For the real mentor set `MENTOR_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`.

## Checks

```bash
npm run lint && npm run typecheck
npm test                     # unit + integration (in-memory Postgres), 53 tests
npm run build && npm run test:e2e   # browser tests against a production build
EVAL_CONFIRM=yes npm run eval        # 50 hard questions against the real model (costs money)
```

`npm run eval` writes a transcript to `evals/results/` for the reviewer.
Run one category with `EVAL_ONLY=crisis` or one case with `EVAL_ONLY=fiqh-2`.

## Deploy

Any Node host with Postgres works. Two options are ready:

- **Vercel**: `vercel.json` sets a once-a-minute cron for reminders (needs a
  Pro plan; Hobby allows daily crons only). Vercel sends `CRON_SECRET` as a bearer token.
- **Docker**: `docker build -t rafiq .` (standalone output, non-root, health check).
  Call `GET /api/cron/reminders` with `Authorization: Bearer $CRON_SECRET` every minute
  from any scheduler.

Run `npm run db:migrate` against the production database before each release.
Production refuses to start with the mock mentor, console mail, or no `CRON_SECRET`.

## Where things are

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The mentor's instructions are in
`content/mentor/` (Tamer's skill goes there), safety contacts in `content/safety.ts`,
review questions in `content/evening-review.ts`, onboarding disclosures in
`content/disclosures.ts`.
