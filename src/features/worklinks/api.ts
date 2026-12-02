import { supabase } from '@/lib/supabaseClient'
import { logger } from '@/lib/monitoring'
import type { Worklink, WorklinkGroup } from './types'

async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser()
  const id = data.user?.id
  if (!id) throw new Error('Требуется вход в аккаунт')
  return id
}

export async function listGroups(): Promise<WorklinkGroup[]> {
  const { data, error } = await supabase
    .from('worklinks_groups')
    .select('*')
    .order('position', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })
  if (error) {
    logger.error('API listGroups error:', error)
    throw error
  }
  return (data ?? []) as WorklinkGroup[]
}

export async function createGroup(name: string, color: string, position: number): Promise<WorklinkGroup> {
  const userId = await requireUserId()
  const { data, error } = await supabase
    .from('worklinks_groups')
    .insert({ name, color, position, user_id: userId })
    .select()
    .single()
  if (error) throw error
  return data as WorklinkGroup
}

export async function updateGroup(id: string, changes: Partial<Pick<WorklinkGroup, 'name' | 'color' | 'position'>>) {
  const { data, error } = await supabase.from('worklinks_groups').update(changes).eq('id', id).select().single()
  if (error) throw error
  return data as WorklinkGroup
}

export async function deleteGroup(id: string) {
  const { error } = await supabase.from('worklinks_groups').delete().eq('id', id)
  if (error) throw error
}

export async function listLinks(): Promise<Worklink[]> {
  const { data, error } = await supabase
    .from('worklinks')
    .select('*')
    .order('pinned', { ascending: false })
    .order('position', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(2000)
  if (error) {
    logger.error('API listLinks error:', error)
    throw error
  }
  return (data ?? []) as Worklink[]
}

export type LinkDraft = {
  title: string
  url: string
  group_id: string | null
  pinned?: boolean
}

export async function createLink(draft: LinkDraft): Promise<Worklink> {
  const userId = await requireUserId()
  const { data, error } = await supabase
    .from('worklinks')
    .insert({ ...draft, pinned: draft.pinned ?? false, user_id: userId })
    .select()
    .single()
  if (error) throw error
  return data as Worklink
}

export async function createLinks(drafts: LinkDraft[]): Promise<Worklink[]> {
  if (drafts.length === 0) return []
  const userId = await requireUserId()
  const { data, error } = await supabase
    .from('worklinks')
    .insert(drafts.map((d) => ({ ...d, pinned: d.pinned ?? false, user_id: userId })))
    .select()
  if (error) throw error
  return (data ?? []) as Worklink[]
}

export async function updateLink(id: string, changes: Partial<LinkDraft>): Promise<Worklink> {
  const { data, error } = await supabase.from('worklinks').update(changes).eq('id', id).select().single()
  if (error) throw error
  return data as Worklink
}

export async function deleteLink(id: string) {
  const { error } = await supabase.from('worklinks').delete().eq('id', id)
  if (error) throw error
}

/** Фиксирует открытие: счётчик + время. Ошибки не критичны для UX. */
export async function markOpened(links: Worklink[]) {
  const now = new Date().toISOString()
  await Promise.all(
    links.map((l) =>
      supabase
        .from('worklinks')
        .update({ open_count: l.open_count + 1, last_opened_at: now })
        .eq('id', l.id),
    ),
  ).catch((err) => logger.error('markOpened failed:', err))
}
