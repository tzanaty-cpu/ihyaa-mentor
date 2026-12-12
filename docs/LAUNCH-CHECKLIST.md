# Launch checklist

The code is ready for a pilot. These items are not code, and each one blocks
real students from using it.

## Content and religious review
- [ ] **Tamer's mentor skill**: put the skill's system prompt in `content/mentor/system-prompt.md`
      and its reference files in `content/mentor/references/`. The current prompt is a draft
      written from the plan.
- [ ] **A named reviewer** (approved by the association) who reads eval transcripts,
      approves sayings and handles reports.
- [ ] **Approved sayings**: enter real sayings in the console, copied word for word with
      the book (and page). Delete the dev placeholders (`[نص تجريبي...]`) from any real database.
- [ ] **Rights agreement** with the association for using Dr. Hassan's texts.
- [ ] **Review questions** in `content/evening-review.ts` approved by the reviewer.
- [ ] Run `EVAL_CONFIRM=yes npm run eval`; the reviewer signs off on every transcript.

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
- [ ] Final app name approved by the association (`APP_NAME`).
- [ ] Donation account agreed (`DONATION_URL`, `DONATION_DETAILS`).
- [ ] **Text only or voice from day one**: ask Tamer (voice is not built).
- [ ] Model choice: default `claude-opus-5-5`; `claude-sonnet-5-5` is cheaper (the plan's cost
      estimate assumed Sonnet). Decide after the eval run.

## Operations
- [ ] Production Postgres (backups on, in a region near Egypt), `npm run db:migrate`.
- [ ] Secrets from `npm run keys:generate` stored in the host's secret store, plus a copy of
      `DATA_ENCRYPTION_KEYS` kept offline (losing it loses every chat).
- [ ] SMTP sender with SPF/DKIM on the sending domain.
- [ ] Cron calling `/api/cron/reminders` every minute.
- [ ] `SIGNUP_COUNTRIES=EG` if sign-ups should be limited to Egypt.
- [ ] Error alerting on the host's logs.
