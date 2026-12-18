-- Notes list without the full text: the list used to `select('*')` every note's whole content
-- (and stopped at 500 notes). A short generated preview is enough for the cards; the editor
-- loads the full content when a note is opened.
--
-- Idempotent: safe to run again.

alter table public.notes
  add column if not exists content_preview text
  generated always as (left(content, 600)) stored;

-- Keyset-friendly order for the paged list: pinned first, then most recently updated
create index if not exists idx_notes_user_list
  on public.notes (user_id, pinned desc, updated_at desc, id);
