// Work Links tab: groups of bookmarks. Favicons are derived from the URL by the app, nothing to store.
import { DESTRUCTIVE, READ, WRITE, contains, defined, deleteByIds, fetchAll, getOrThrow, nextPosition, unwrap } from './util.mjs'

const GROUP_FIELDS = 'id,name,color,position'
const LINK_FIELDS = 'id,group_id,title,url,pinned,position,open_count,last_opened_at,created_at'
// Same palette as the group dialog in the app.
const COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#64748b']

/** Same rule as the app (features/worklinks/utils.ts): only safe http(s) URLs. */
export function normalizeUrl(raw) {
  const value = String(raw).trim()
  if (!value) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
  try {
    const u = new URL(withScheme)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null
    return u.toString()
  } catch {
    return null
  }
}

function requireUrl(raw) {
  const url = normalizeUrl(raw)
  if (!url) throw new Error(`Not a valid http(s) URL: ${raw}`)
  return url
}

export function registerWorklinkTools({ tool, supabase, z }) {
  const getGroup = (id) => getOrThrow(supabase, 'worklinks_groups', id, GROUP_FIELDS, 'Link group')
  const color = z.string().regex(/^#[0-9a-fA-F]{6}$/)
  const linkInput = z.object({
    url: z.string().min(1).max(2000),
    title: z.string().max(200).optional().describe('Empty = the app shows the domain'),
    pinned: z.boolean().optional(),
  })

  /** Links in display order; `groupId` (a uuid, or null for ungrouped) narrows them in the query. */
  const allLinks = (groupId) =>
    fetchAll(() =>
      (groupId === undefined ? supabase.from('worklinks').select(LINK_FIELDS) : groupId === null
        ? supabase.from('worklinks').select(LINK_FIELDS).is('group_id', null)
        : supabase.from('worklinks').select(LINK_FIELDS).eq('group_id', groupId))
        .order('pinned', { ascending: false })
        .order('position', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
    )

  /** Insert links into a group, skipping URLs that are already there. */
  async function insertLinks(user, groupId, links) {
    const existing = new Set((await allLinks(groupId ?? null)).map((l) => l.url))
    const skipped = []
    const rows = []
    for (const link of links) {
      const url = requireUrl(link.url)
      if (existing.has(url)) {
        skipped.push(url)
        continue
      }
      existing.add(url)
      rows.push({ user_id: user.id, group_id: groupId, url, title: link.title?.trim() ?? '', pinned: link.pinned ?? false })
    }
    const added = rows.length ? unwrap(await supabase.from('worklinks').insert(rows).select(LINK_FIELDS)) : []
    return { added, skipped_duplicates: skipped }
  }

  tool(
    'list_worklinks',
    {
      title: 'List work links',
      description: 'All link groups with their links, plus links without a group. Optional text search over title and URL.',
      input: { group_id: z.string().uuid().optional(), search: z.string().max(200).optional() },
      annotations: READ,
    },
    async ({ group_id, search }) => {
      const [groups, links] = await Promise.all([
        group_id ? null : supabase.from('worklinks_groups').select(GROUP_FIELDS).order('position', { ascending: true, nullsFirst: false }).then(unwrap),
        allLinks(group_id),
      ])
      const needle = search?.trim()
      const shown = needle ? links.filter((l) => contains(l.title, needle) || contains(l.url, needle)) : links
      const inGroup = (id) => shown.filter((l) => l.group_id === id)
      if (group_id) return { group: await getGroup(group_id), links: inGroup(group_id) }
      return { groups: (groups ?? []).map((g) => ({ ...g, links: inGroup(g.id) })), ungrouped: inGroup(null) }
    }
  )

  tool(
    'create_link_group',
    {
      title: 'Create link group',
      description: 'Create a Work Links group (usually one per project), optionally with its links. Check list_worklinks first.',
      input: { name: z.string().min(1).max(120), color: color.optional(), links: z.array(linkInput).max(100).optional() },
      annotations: WRITE,
    },
    async ({ name, color: chosen, links = [] }, user) => {
      links.forEach((l) => requireUrl(l.url)) // fail before creating an empty group
      const position = await nextPosition(supabase, 'worklinks_groups')
      const group = unwrap(
        await supabase
          .from('worklinks_groups')
          .insert({ user_id: user.id, name: name.trim(), position, color: chosen ?? COLORS[position % COLORS.length] })
          .select(GROUP_FIELDS)
          .single()
      )
      return { group, ...(await insertLinks(user, group.id, links)) }
    }
  )

  tool(
    'update_link_group',
    {
      title: 'Update link group',
      description: 'Rename, recolor or reorder a Work Links group.',
      input: {
        group_id: z.string().uuid(),
        name: z.string().min(1).max(120).optional(),
        color: color.optional(),
        position: z.number().int().min(0).optional(),
      },
      annotations: WRITE,
    },
    async ({ group_id, ...fields }) => {
      const patch = defined(fields)
      if (Object.keys(patch).length === 0) throw new Error('Nothing to update.')
      await getGroup(group_id)
      return unwrap(await supabase.from('worklinks_groups').update(patch).eq('id', group_id).select(GROUP_FIELDS).single())
    }
  )

  tool(
    'delete_link_group',
    {
      title: 'Delete link group',
      description: 'Permanently delete a group. Its links are kept without a group unless delete_links_too is true.',
      input: { group_id: z.string().uuid(), delete_links_too: z.boolean().default(false) },
      annotations: DESTRUCTIVE,
    },
    async ({ group_id, delete_links_too }) => {
      const group = await getGroup(group_id)
      let deletedLinks = 0
      if (delete_links_too) {
        deletedLinks = unwrap(await supabase.from('worklinks').delete().eq('group_id', group_id).select('id'))?.length ?? 0
      }
      await deleteByIds(supabase, 'worklinks_groups', [group_id])
      return { deleted_group: group, deleted_links: deletedLinks }
    }
  )

  tool(
    'add_links',
    {
      title: 'Add links',
      description: 'Add one or more links to a group (or without a group). URLs already in that group are skipped.',
      input: { group_id: z.string().uuid().nullable().default(null), links: z.array(linkInput).min(1).max(100) },
      annotations: WRITE,
    },
    async ({ group_id, links }, user) => {
      if (group_id) await getGroup(group_id)
      return insertLinks(user, group_id, links)
    }
  )

  tool(
    'update_link',
    {
      title: 'Update link',
      description: 'Change a link’s title, URL, group, pin or order. Only the given fields change.',
      input: {
        link_id: z.string().uuid(),
        title: z.string().max(200).optional(),
        url: z.string().max(2000).optional(),
        group_id: z.string().uuid().nullable().optional().describe('null removes it from its group'),
        pinned: z.boolean().optional(),
        position: z.number().int().min(0).optional(),
      },
      annotations: WRITE,
    },
    async ({ link_id, url, ...fields }) => {
      const patch = defined(fields)
      if (url !== undefined) patch.url = requireUrl(url)
      if (Object.keys(patch).length === 0) throw new Error('Nothing to update.')
      if (patch.group_id) await getGroup(patch.group_id)
      await getOrThrow(supabase, 'worklinks', link_id, 'id', 'Link')
      return unwrap(await supabase.from('worklinks').update(patch).eq('id', link_id).select(LINK_FIELDS).single())
    }
  )

  tool(
    'delete_links',
    {
      title: 'Delete links',
      description: 'Permanently delete links.',
      input: { link_ids: z.array(z.string().uuid()).min(1).max(100) },
      annotations: DESTRUCTIVE,
    },
    async ({ link_ids }) => ({ deleted: await deleteByIds(supabase, 'worklinks', link_ids) })
  )
}
