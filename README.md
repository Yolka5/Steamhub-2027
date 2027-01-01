# Steamhub

Tool hub for FRC team 1577 Steampunk. See [PLAN.md](PLAN.md) for what it is and where it's going.

## Run it

```bash
npm install
npm run dev
```

Opens on http://localhost:5173. Data lives in the `steamhub-2027` Supabase project. The URL and publishable key are in `.env`.

## Stack

- Vite, React, TypeScript, React Router
- Supabase: Postgres, Google sign-in, photo storage, realtime
- Design: ttm-design tokens in `src/styles`, with Night Machine for big titles, Newsreader for section titles and Instrument Sans for text

## Languages

Pages are written in English and shown in English, French, Norwegian, Russian or Hebrew. After changing any wording, run `npm run i18n` to see what needs translating. [TRANSLATIONS.md](TRANSLATIONS.md) says how it works.

## Database migrations

Files in `supabase/migrations` are named by the exact version the live database records, like `20261202095722_changes.sql`, and the two lists must match one to one, or the Supabase Preview check on GitHub fails. Apply a new migration with Supabase's apply migration (MCP or `supabase db push`), never as plain SQL, then name the file after the version it got: `select version, name from supabase_migrations.schema_migrations order by version desc limit 1;`.
