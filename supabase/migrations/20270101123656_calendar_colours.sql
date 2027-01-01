-- Calendar colours: an event or a task can have its own colour, and the whole team has one too.
-- Adds only. Nothing that's there changes: no colour means the group's, the section's or the team's.

alter table public.events add column if not exists color text;
alter table public.tasks add column if not exists color text;

-- A palette key ('blue') or a custom '#rrggbb', as cal_sections.color and cal_groups.color hold.
alter table public.events drop constraint if exists events_color_check;
alter table public.events add constraint events_color_check check (color is null or color ~ '^([a-z]{3,12}|#[0-9a-f]{6})$');
alter table public.tasks drop constraint if exists tasks_color_check;
alter table public.tasks add constraint tasks_color_check check (color is null or color ~ '^([a-z]{3,12}|#[0-9a-f]{6})$');

comment on column public.events.color is 'Own colour in the Calendar. Null: its group''s, or the whole team''s. Never sent to Google.';
comment on column public.tasks.color is 'Own colour in the Calendar. Null: its group''s.';

-- The whole team's colour, one row in settings. Missing means orange. Any member can change it,
-- like the sections' colours.
drop policy if exists "members write team colour" on public.settings;
create policy "members write team colour" on public.settings for all to authenticated
  using (key = 'calendar_team_color' and public.is_member())
  with check (key = 'calendar_team_color' and public.is_member());
