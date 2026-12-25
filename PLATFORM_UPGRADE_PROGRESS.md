# InterviewX AI Platform Upgrade Progress

This file tracks the master product-upgrade work authorized by the follow-up request. The pasted specification ends at “# 9. Face”; implementation is limited to requirements visible before that cutoff.

## Current implementation

- The existing Next.js, Supabase, Gemini Live, Judge0, and Monaco architecture remains in place. Interview coding and standalone Coding Practice remain separate systems.
- Interview setup now uses eight target salary bands from 0–5 LPA through 40–50 LPA and carries interview difficulty and interview mode into planning/session creation.
- Added a dedicated System Design interview plan for supported interview durations, mode-specific evaluation, and report rendering.
- Added the initial Aptitude experience: 51-topic catalog, section practice, server-graded attempts, bookmarks, profile metrics, question navigation/review markers, and a fixed 90-minute assessment with persisted answers and authoritative deadline restoration.
- Added a JSONL aptitude content importer with schema/topic/duplicate checks and a dry-run option; validated a BOM-prefixed Windows input sample without modifying the bank.
- Coding Practice streaks now count accepted submissions only, use the candidate's local timezone, include yesterday when determining a current streak, and expose a 365-day activity series, longest streak, daily goal, and milestone data.
- Aptitude question answer keys and explanations remain server-side until the attempt/assessment is submitted.
- The aptitude bank currently contains **32 authored questions**: Quantitative 12, Logical 10, Verbal 10. This does not meet the requested 2,000 questions per section.

## Database status

- Added `supabase/migrations/20261130010000_aptitude_practice.sql` for owner-scoped attempts, bookmarks, and assessment state.
- The migration has **not** been executed. Apply it manually in Supabase before using persisted Aptitude features.
- Repository inspection cannot establish which migrations are already applied to the hosted Supabase project.

## Verification status

- Aptitude unit tests: 3/3 passed.
- Aptitude bank validator: 32 questions across 51 catalogued topics verified; minimum 10 authored questions per section for the current 30-question assessment.
- Interview engine tests: 7/7 passed; Coding Practice tests: 19/19 passed, including local-time streak regression.
- Aptitude JSONL importer dry-run: one sample question validated; bank unchanged.
- TypeScript, targeted ESLint, and production build passed. The build retains the pre-existing Next.js middleware deprecation warning.
- No authenticated browser test or hosted database integration test has been performed.

## Earlier audit notes

- The app uses Supabase Auth/Postgres/Storage, Gemini Live, Judge0, and Monaco. Keep interview coding under `src/lib/coding/*` and Coding Practice under `src/lib/coding-practice/*`.
- The Coding Practice bank contains 20 local problems. Prior runner validation generated 200 problem-language pairs; 120 were compiled or syntax-checked locally, while 80 could not be locally compiled because required toolchains were not installed. This is not evidence that every pair executes on Judge0.
- Prior audit found that the configured live Supabase project reported no `public.users` table; auth profile rendering was changed to use Auth metadata rather than depending on that optional mirror.
- Browser verification of Google OAuth, real Judge0 execution, and hosted Supabase persistence remains outstanding.
