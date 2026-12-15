/* src/features/notes/types.ts */
export type Note = {
  id: string;
  user_id: string;
  title: string;
  content: string;
  pinned: boolean;
  folder_id?: string | null;
  created_at: string;
  updated_at: string;
  /** Generated server-side from content (first 600 chars); read-only. */
  content_preview?: string | null;
};

/**
 * A note as the list loads it: no full content, only `content_preview`. Notes that were just
 * created or saved in this session carry their full `content`.
 */
export type NoteSummary = Omit<Note, 'content'> & { content?: string };

/** True when the full content is present (not just the list preview). */
export function hasFullContent(note: NoteSummary | Note | null | undefined): note is Note {
  return !!note && typeof note.content === 'string';
}
