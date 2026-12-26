-- The Handbook's articles, one row per language. The texts are not in the repo: it's public.
create table public.handbook_articles (
  slug text not null,
  lang text not null check (lang in ('en', 'he')),
  title text not null,
  lead text not null default '',
  body text not null default '',
  updated_at timestamptz not null default now(),
  primary key (slug, lang)
);
alter table public.handbook_articles enable row level security;
create policy "members read handbook articles" on public.handbook_articles for select to authenticated using ((select public.is_member()));
create policy "admin adds handbook articles" on public.handbook_articles for insert to authenticated with check ((select public.is_admin()));
create policy "admin edits handbook articles" on public.handbook_articles for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin deletes handbook articles" on public.handbook_articles for delete to authenticated using ((select public.is_admin()));
revoke all on public.handbook_articles from anon;
