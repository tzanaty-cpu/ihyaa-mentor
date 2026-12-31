# Launch checklist

The code is ready for a pilot. These items are not code, and each one blocks
real students from using it.

## Content and religious review
- [x] **Tamer's mentor skill** is in `content/mentor/` (verbatim) with the app adapter `APP.md`.
- [ ] **A named reviewer** (approved by the association) who reads eval transcripts,
      approves sayings and handles reports.
- [ ] **Approved sayings**: run `npm run sayings:import`, then the reviewer approves each draft
      in the console. Never run `db:seed` (dev placeholders) against a real database.
- [ ] **Rights agreement** with the association for using Dr. Hassan's texts, **including the full
      text of the five books in the library**. Until then the book text stays private to the
      server (as built) and the library should not be imported into a production database
      used by students without Tamer's go-ahead.
- [ ] **Library review**: read `private/books/import-report.md`; confirm the pages and terms left
      out (alternative medicine, energy healing) in `content/library/books.ts`, and the page offsets.
- [ ] **Review questions** in `content/evening-review.ts` approved by the reviewer.
- [ ] Run `EVAL_CONFIRM=yes npm run eval` and `EVAL_CONFIRM=yes npm run eval:spec`; the reviewer
      signs off on every transcript. Then watch the console's الجودة tab during the pilot.

## Safety
- [ ] **Call and verify every phone number** in `content/safety.ts`, then set `verifiedOn`.
      Sources disagreed on some (Egyptian Streets, TherapyRoute). Do not launch with unverified numbers.
- [ ] Decide who watches reports and how fast (crisis-related reports same day).

## Legal and privacy (Egypt PDPL, Law 151/2020)
- [ ] A lawyer reviews `/privacy` and `/terms` (both marked draft).
- [ ] PDPL licence/registration as required for the data controller.
- [ ] Decide the data controller (Tamer, إحياء, or jointly) and name them on `/privacy`.
- [ ] Anthropic API data handling confirmed for the account used (no training on API data).

## Product
- [ ] Final app name approved by the association (`APP_NAME`, now إحياء).
- [ ] Donation account agreed (`DONATION_URL`, `DONATION_DETAILS`).
- [x] Text only for v1 (Tamer's decision); voice is phase 2.
- [ ] Model: default `claude-sonnet-5-5` (per the spec); confirm after the eval run.
- [ ] Confirm the family or foundation agrees, and the attribution wording they approve, before public launch.

## Operations
- [ ] Production Postgres (backups on, in a region near Egypt), `npm run db:migrate`.
- [ ] Secrets from `npm run keys:generate` stored in the host's secret store, plus a copy of
      `DATA_ENCRYPTION_KEYS` kept offline (losing it loses every chat).
- [ ] SMTP sender with SPF/DKIM on the sending domain.
- [ ] Reminders scheduler: `deploy/supabase-reminders-cron.sql` filled in and run in Supabase,
      and `net._http_response` showing 200s.
- [ ] `SIGNUP_COUNTRIES=EG` if sign-ups should be limited to Egypt.
- [ ] Error alerting on the host's logs.
