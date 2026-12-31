-- Reminders scheduler for إحياء on Supabase (pg_cron + pg_net), used in place of
-- Vercel Cron, whose free plan only runs once a day.
--
-- Every minute, Supabase calls GET <app address>/api/cron/reminders with
-- "Authorization: Bearer <CRON_SECRET>", which sends the reminders that are due.
--
-- Run it once, after the first deploy, in Supabase → SQL Editor:
--   1. Replace the two placeholders below with the real values: the app's address
--      (no trailing slash) and the same CRON_SECRET that is set on Vercel.
--      Never commit the filled-in copy.
--   2. Run the whole file. It is safe to run again, for example after changing the
--      app's address or rotating CRON_SECRET (update Vercel first, then rerun this).
--
-- Both values are kept in Supabase Vault (encrypted at rest), so they do not appear
-- in the scheduled job's text.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  app_url constant text := 'REPLACE_WITH_APP_ADDRESS';   -- e.g. https://ihyaa-mentor.vercel.app
  cron_secret constant text := 'REPLACE_WITH_CRON_SECRET';
  existing uuid;
begin
  if app_url like 'REPLACE_%' or cron_secret like 'REPLACE_%' then
    raise exception 'Fill in the app address and CRON_SECRET at the top of this block first.';
  end if;
  if app_url !~ '^https://[^/]+$' then
    raise exception 'The app address must start with https:// and have no path or trailing slash.';
  end if;

  select id into existing from vault.secrets where name = 'ihyaa_app_url';
  if existing is null then
    perform vault.create_secret(app_url, 'ihyaa_app_url', 'إحياء: app address the reminders job calls');
  else
    perform vault.update_secret(existing, app_url);
  end if;

  select id into existing from vault.secrets where name = 'ihyaa_cron_secret';
  if existing is null then
    perform vault.create_secret(cron_secret, 'ihyaa_cron_secret', 'إحياء: CRON_SECRET, same value as on Vercel');
  else
    perform vault.update_secret(existing, cron_secret);
  end if;
end $$;

-- Every minute: send due reminders. (cron.schedule replaces a job with the same name.)
select cron.schedule(
  'ihyaa-reminders',
  '* * * * *',
  $job$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'ihyaa_app_url') || '/api/cron/reminders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'ihyaa_cron_secret')
    ),
    timeout_milliseconds := 55000
  );
  $job$
);

-- Daily: keep a week of the scheduler's own run history.
select cron.schedule(
  'ihyaa-cron-history-cleanup',
  '17 3 * * *',
  $job$ delete from cron.job_run_details where end_time < now() - interval '7 days' $job$
);

-- To check it is working, a few minutes later:
--   select jobname, schedule, active from cron.job;
--   select status_code, created from net._http_response order by created desc limit 5;  -- expect 200
-- A 401 means the CRON_SECRET here and on Vercel differ.
--
-- To stop it:
--   select cron.unschedule('ihyaa-reminders');
