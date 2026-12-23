-- Prototype experiments (PROTO_DRIVE.md, "Experiment page"): the team's experiment sheet as
-- Steamhub's structure. Claude fills it through the connector from the Drive test folder; the page
-- computes the answer, chart, results by setting and proof from the tests.

-- The plan, on the prototype. plan holds:
--   question, requirement, setup, steps (text[]), success, decision,
--   vary (the parameter name being compared), measure (main measure name), unit,
--   lower_is_better, target_rate (0..1), target_value, by_name, via, at.
-- The owner stays owner_id.
alter table public.prototypes
  add column if not exists plan jsonb not null default '{}'::jsonb,
  add column if not exists stage text check (stage in ('play', 'compare', 'prove')),
  add column if not exists deadline date,
  -- { text, by_name, via, at }: the written conclusion, shown under the numbers.
  add column if not exists conclusion jsonb;

-- A try that never ran (clip stopped early, rollers never on) is kept, and left out of every count.
alter table public.prototype_tests drop constraint if exists prototype_tests_result_check;
alter table public.prototype_tests
  add constraint prototype_tests_result_check check (result in ('worked', 'partly', 'failed', 'not_run'));

alter table public.prototype_tests
  -- Named measured numbers, {"Collection time": 0.38}. measure_name / measure_value stay the main one.
  add column if not exists measures jsonb not null default '{}'::jsonb,
  -- Named moments in the video, in seconds from its start, {"contact": 3.25, "stop": 3.5}.
  add column if not exists moments jsonb not null default '{}'::jsonb,
  add column if not exists fail_reason text not null default '',
  -- Names of the settings that weren't clear on the recording (shown as hollow dots).
  add column if not exists unsure text[] not null default '{}',
  -- The Drive file of the video; video_link holds its link.
  add column if not exists drive_id text,
  add column if not exists round text not null default '',
  -- 'claude' when the try was added or last changed through the connector.
  add column if not exists via text;
