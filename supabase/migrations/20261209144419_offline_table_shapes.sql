-- Offline changes (SERVER.md step 1, 2026-12-09): the app saves a change on the device when there's
-- no connection and shows it at once. To show a new row the way the database would store it, it
-- needs each column's default (status 'available', created_at now()) and each table's key.
create or replace function public.table_shapes() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(t.table_name, t.shape), '{}'::jsonb)
  from (
    select c.table_name,
      jsonb_build_object(
        'defaults', coalesce(jsonb_object_agg(c.column_name, c.column_default) filter (where c.column_default is not null), '{}'::jsonb),
        'nullable', coalesce(jsonb_agg(c.column_name) filter (where c.is_nullable = 'YES'), '[]'::jsonb),
        'identity', coalesce(jsonb_agg(c.column_name) filter (where c.is_identity = 'YES' or c.column_default like 'nextval(%'), '[]'::jsonb),
        'key', (
          select coalesce(jsonb_agg(k.column_name order by k.ordinal_position), '[]'::jsonb)
          from information_schema.table_constraints tc
          join information_schema.key_column_usage k on k.constraint_name = tc.constraint_name and k.table_schema = tc.table_schema
          where tc.table_schema = 'public' and tc.table_name = c.table_name and tc.constraint_type = 'PRIMARY KEY'
        )
      ) as shape
    from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public'
    group by c.table_name
  ) t;
$$;
revoke all on function public.table_shapes() from public, anon;
grant execute on function public.table_shapes() to authenticated;
