/* src/features/notes/api.ts */
import { supabase } from '@/lib/supabaseClient';
import { logger } from '@/lib/monitoring';
import { fetchAllPages } from '@/lib/supabasePaging';
import type { Note, NoteSummary } from './types';

export type SortKey = 'updated_at' | 'created_at' | 'title';

/** Notes per list page. */
export const NOTES_PAGE_SIZE = 60;

/** Everything a card needs, without the full text. */
const LIST_COLUMNS = 'id,user_id,title,pinned,folder_id,created_at,updated_at,content_preview';

function isMissingColumnError(error: { message?: string; code?: string } | null) {
  if (!error) return false
  return error.code === '42703' || /column .* does not exist/i.test(error.message || '')
}

async function currentUserId(): Promise<string | null> {
  const { data: auth } = await supabase.auth.getUser()
  return auth.user?.id ?? null
}

type ListOptions = { offset?: number; limit?: number }

/**
 * One page of the notes list (pinned first), without full content. `hasMore` is true when
 * another page may follow. Falls back to full rows when the content_preview migration
 * isn't applied yet.
 */
export async function listNotes(
  query: string,
  sort: SortKey = 'updated_at',
  folderId?: string | null,
  { offset = 0, limit = NOTES_PAGE_SIZE }: ListOptions = {}
): Promise<{ items: NoteSummary[]; hasMore: boolean }> {
  const userId = await currentUserId()
  if (!userId) return { items: [], hasMore: false }

  const build = (columns: string) => {
    let req = supabase.from('notes').select(columns).eq('user_id', userId)
    if (query?.trim()) req = req.ilike('title', `%${query.trim()}%`)
    // Sentinels: ALL = everything, UNFILED = folder_id IS NULL.
    if (folderId && folderId !== 'ALL') {
      req = folderId === 'UNFILED' ? req.is('folder_id', null) : req.eq('folder_id', folderId)
    }
    return req
      .order('pinned', { ascending: false })
      .order(sort, { ascending: sort === 'title' })
      .order('id', { ascending: true })
      .range(offset, offset + limit - 1)
  }

  let { data, error } = await build(LIST_COLUMNS)
  if (error && isMissingColumnError(error)) {
    const fallback = await build('*')
    data = fallback.data
    error = fallback.error
  }

  if (error) {
    logger.error('API listNotes error:', error)
    throw error
  }

  const items = ((data ?? []) as unknown) as NoteSummary[]
  logger.debug('listNotes fetched', { count: items.length, offset })
  return { items, hasMore: items.length === limit }
}

/** One note with its full content. Throws when it can't be read. */
export async function getNote(id: string): Promise<Note> {
  const { data, error } = await supabase.from('notes').select('*').eq('id', id).single()
  if (error) {
    logger.error('API getNote error:', error)
    throw error
  }
  return data as Note
}

/** Every note (full content) in a folder, read in pages; for export. */
export async function listNotesForExport(folderId?: string | null): Promise<Note[]> {
  const userId = await currentUserId()
  if (!userId) return []
  return fetchAllPages<Note>((from, to) => {
    let req = supabase.from('notes').select('*').eq('user_id', userId)
    if (folderId && folderId !== 'ALL') {
      req = folderId === 'UNFILED' ? req.is('folder_id', null) : req.eq('folder_id', folderId)
    }
    return req.order('updated_at', { ascending: false }).order('id', { ascending: true }).range(from, to)
  })
}

export async function createNote(payload: Partial<Note>) {
  const userId = await currentUserId()
  if (!userId) throw new Error('Not signed in')

  const { data, error } = await supabase
    .from('notes')
    .insert({
      title: payload.title ?? '',
      content: payload.content ?? '',
      pinned: payload.pinned ?? false,
      folder_id: payload.folder_id ?? null,
      user_id: userId,
    })
    .select()
    .single();

  if (error) {
    logger.error('API createNote error:', error);
    throw error;
  }

  logger.debug('API createNote success', { id: data.id });
  return data as Note;
}

export async function updateNote(id: string, changes: Partial<Note>) {
  const {
    user_id: _userId,
    id: _id,
    created_at: _created,
    // Generated column: writing it is an error
    content_preview: _preview,
    ...safeChanges
  } = changes as Partial<Note> & { user_id?: string; created_at?: string }
  const { data, error } = await supabase
    .from('notes')
    .update(safeChanges)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    logger.error('API updateNote error:', error);
    throw error;
  }

  logger.debug('API updateNote success', { id });
  return data as Note;
}

export async function deleteNote(id: string) {
  const { error } = await supabase.from('notes').delete().eq('id', id);
  if (error) {
    logger.error('API deleteNote error:', error);
    throw error;
  }
}

export async function togglePin(id: string, pinned: boolean) {
  return updateNote(id, { pinned });
}
