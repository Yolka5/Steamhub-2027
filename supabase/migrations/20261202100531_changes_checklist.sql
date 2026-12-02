-- Changes are a plain checklist: to do or done, no In progress (Yoni, 2026-12-02).
update public.changes set status = 'todo' where status = 'doing';
alter table public.changes drop constraint if exists changes_status_check;
alter table public.changes add constraint changes_status_check check (status in ('todo', 'done'));
