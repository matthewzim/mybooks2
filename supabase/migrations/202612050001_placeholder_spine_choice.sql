-- Lets a shelf item show the cloth placeholder spine even when the book has a
-- spine photo or an AI spine, so the spine picker can offer the placeholder
-- alongside them.
--
-- Per item, not per book, for the same reason as use_ai_spine: book rows are
-- shared between users, so clearing books.image_url would take the photo away
-- from everyone else.
BEGIN;
ALTER TABLE public.bookshelf_items
  ADD COLUMN IF NOT EXISTS use_placeholder_spine boolean NOT NULL DEFAULT false;
NOTIFY pgrst, 'reload schema';
COMMIT;
