-- NOT APPLIED YET (2026-12-22): waits for Yoni's OK, see TODO.md.
-- From Supabase's security warnings. Trigger functions and the Google Calendar poke were callable
-- over the API by anyone. Triggers keep working: Postgres checks EXECUTE when a trigger is made,
-- not when it fires, and the cron jobs run as postgres.
-- Left alone on purpose: is_admin, is_member and can_delete_robots (row policies call them as the
-- visitor), request_join and signups_open_until (the sign-in screen needs them signed out).
do $$
declare f text;
begin
  foreach f in array array[
    'cal_robot_sync()', 'cal_subsystem_sync()', 'events_gcal_mark()', 'events_gcal_poke()',
    'events_skip_google_echo()', 'gcal_poke()', 'handle_new_user()', 'notify_push()',
    'parts_assign_guard()', 'subsystem_gone_prototypes()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

alter function public.cots_alias_name(text) set search_path = public;
alter function public.cots_norm(text) set search_path = public;
alter function public.cots_tokens(text) set search_path = public;
alter function public.norm_email(text) set search_path = public;
alter function public.parts_done_at() set search_path = public;
alter function public.parts_started_at() set search_path = public;
alter function public.touch_updated_at() set search_path = public;
alter function public.wishlist_stamp() set search_path = public;
