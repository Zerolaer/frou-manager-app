// Notes tab: folders and rich-text notes.
import { htmlToMarkdown, markdownToHtml } from './markdown.mjs'
import { DESTRUCTIVE, READ, WRITE, contains, defined, deleteByIds, fetchAll, getOrThrow, nextPosition, unwrap } from './util.mjs'

const FOLDER_FIELDS = 'id,name,color,position,created_at'
const NOTE_FIELDS = 'id,folder_id,title,content,pinned,created_at,updated_at'

export function registerNoteTools({ tool, supabase, z }) {
  const getFolder = (id) => getOrThrow(supabase, 'notes_folders', id, FOLDER_FIELDS, 'Folder')
  const getNote = (id) => getOrThrow(supabase, 'notes', id, NOTE_FIELDS, 'Note')
  const present = ({ content, ...note }) => ({ ...note, content: htmlToMarkdown(content) })
  const contentInput = z
    .string()
    .max(100000)
    .describe('Markdown: paragraphs, "- " and "1. " lists, # headings, **bold**, *italic*, __underline__, ~~strike~~, [text](https://…)')

  const allNotes = () =>
    fetchAll(() => supabase.from('notes').select(NOTE_FIELDS).order('pinned', { ascending: false }).order('updated_at', { ascending: false }).order('id', { ascending: true }))

  tool('list_note_folders', { title: 'List note folders', description: 'Note folders with the number of notes in each.', annotations: READ }, async () => {
    const [folders, notes] = await Promise.all([
      supabase.from('notes_folders').select(FOLDER_FIELDS).order('created_at', { ascending: true }).then(unwrap),
      allNotes(),
    ])
    return {
      folders: (folders ?? []).map((f) => ({ ...f, notes: notes.filter((n) => n.folder_id === f.id).length })),
      notes_without_folder: notes.filter((n) => !n.folder_id).length,
    }
  })

  tool(
    'create_note_folder',
    {
      title: 'Create note folder',
      description: 'Create a notes folder. Check list_note_folders first.',
      input: { name: z.string().min(1).max(120), color: z.string().max(32).optional() },
      annotations: WRITE,
    },
    async ({ name, color }, user) => {
      const position = await nextPosition(supabase, 'notes_folders')
      return unwrap(
        await supabase
          .from('notes_folders')
          .insert({ user_id: user.id, name: name.trim(), position, ...(color ? { color } : {}) })
          .select(FOLDER_FIELDS)
          .single()
      )
    }
  )

  tool(
    'update_note_folder',
    {
      title: 'Update note folder',
      description: 'Rename or recolor a notes folder.',
      input: { folder_id: z.string().uuid(), name: z.string().min(1).max(120).optional(), color: z.string().max(32).optional() },
      annotations: WRITE,
    },
    async ({ folder_id, ...fields }) => {
      const patch = defined(fields)
      if (Object.keys(patch).length === 0) throw new Error('Nothing to update.')
      await getFolder(folder_id)
      return unwrap(await supabase.from('notes_folders').update(patch).eq('id', folder_id).select(FOLDER_FIELDS).single())
    }
  )

  tool(
    'delete_note_folder',
    {
      title: 'Delete note folder',
      description: 'Permanently delete a folder. Its notes are kept without a folder.',
      input: { folder_id: z.string().uuid() },
      annotations: DESTRUCTIVE,
    },
    async ({ folder_id }) => {
      const folder = await getFolder(folder_id)
      await deleteByIds(supabase, 'notes_folders', [folder_id])
      return { deleted: folder }
    }
  )

  tool(
    'list_notes',
    {
      title: 'List notes',
      description: 'Notes (pinned first, then recently updated) with a short preview. Search covers title and text.',
      input: {
        folder_id: z.string().uuid().nullable().optional().describe('null = notes without a folder'),
        search: z.string().max(200).optional(),
        limit: z.number().int().min(1).max(200).default(50),
      },
      annotations: READ,
    },
    async ({ folder_id, search, limit }) => {
      let notes = (await allNotes()).map(present)
      if (folder_id !== undefined) notes = notes.filter((n) => (n.folder_id ?? null) === folder_id)
      const needle = search?.trim()
      if (needle) notes = notes.filter((n) => contains(n.title, needle) || contains(n.content, needle))
      return {
        total: notes.length,
        notes: notes.slice(0, limit).map(({ content, ...n }) => ({ ...n, preview: content.slice(0, 200) })),
      }
    }
  )

  tool(
    'get_note',
    { title: 'Read note', description: 'Full text of a note as Markdown.', input: { note_id: z.string().uuid() }, annotations: READ },
    async ({ note_id }) => present(await getNote(note_id))
  )

  tool(
    'create_note',
    {
      title: 'Create note',
      description: 'Create a note, optionally in a folder.',
      input: {
        title: z.string().min(1).max(300),
        content: contentInput.optional(),
        folder_id: z.string().uuid().nullable().optional(),
        pinned: z.boolean().optional(),
      },
      annotations: WRITE,
    },
    async ({ title, content, folder_id, pinned }, user) => {
      if (folder_id) await getFolder(folder_id)
      return present(
        unwrap(
          await supabase
            .from('notes')
            .insert({
              user_id: user.id,
              title: title.trim(),
              content: content ? markdownToHtml(content) : '',
              folder_id: folder_id ?? null,
              pinned: pinned ?? false,
            })
            .select(NOTE_FIELDS)
            .single()
        )
      )
    }
  )

  tool(
    'update_note',
    {
      title: 'Update note',
      description:
        'Change title, folder, pin or text. Prefer append to add text: content replaces the whole note, so read it with get_note first and keep what the user did not ask to change.',
      input: {
        note_id: z.string().uuid(),
        title: z.string().min(1).max(300).optional(),
        content: contentInput.optional(),
        append: contentInput.optional().describe('Markdown added to the end, existing formatting untouched'),
        folder_id: z.string().uuid().nullable().optional(),
        pinned: z.boolean().optional(),
      },
      annotations: WRITE,
    },
    async ({ note_id, content, append, ...fields }) => {
      if (content !== undefined && append !== undefined) throw new Error('Give either content or append, not both.')
      const note = await getNote(note_id)
      const patch = defined(fields)
      if (content !== undefined) patch.content = markdownToHtml(content)
      if (append !== undefined) patch.content = (note.content ?? '') + markdownToHtml(append)
      if (Object.keys(patch).length === 0) throw new Error('Nothing to update.')
      if (patch.folder_id) await getFolder(patch.folder_id)
      return present(unwrap(await supabase.from('notes').update(patch).eq('id', note_id).select(NOTE_FIELDS).single()))
    }
  )

  tool(
    'delete_notes',
    {
      title: 'Delete notes',
      description: 'Permanently delete notes.',
      input: { note_ids: z.array(z.string().uuid()).min(1).max(100) },
      annotations: DESTRUCTIVE,
    },
    async ({ note_ids }) => ({ deleted: await deleteByIds(supabase, 'notes', note_ids) })
  )
}
