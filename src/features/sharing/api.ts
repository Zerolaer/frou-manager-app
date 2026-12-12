// Sharing of a single task project. Access is enforced by the database
// (supabase/migrations/20261212120000_tasks_project_sharing.sql); this is only the client.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'

export type ShareRole = 'viewer' | 'editor'

export type SharedProject = { id: string; name: string; color?: string; role: ShareRole }

export type ProjectMember = { user_id: string; email: string; role: ShareRole }

export type ProjectInvite = { id: string; email: string; role: ShareRole; expires_at: string }

export type InviteState = {
  status:
    | 'signin'
    | 'invalid'
    | 'wrong_account'
    | 'email_unconfirmed'
    | 'revoked'
    | 'used'
    | 'expired'
    | 'owner'
    | 'already_member'
    | 'ok'
    | 'accepted'
  project_id?: string
  project_name?: string
  role?: ShareRole
}

/** Projects other people shared with this user. Empty (not an error) before the migration is applied. */
export async function fetchSharedProjects(userId: string): Promise<SharedProject[]> {
  return (await querySharedProjects(userId)) ?? []
}

/** `null` means the request failed — not the same as "nothing is shared with me". */
async function querySharedProjects(userId: string): Promise<SharedProject[] | null> {
  const { data, error } = await supabase
    .from('tasks_project_members')
    .select('role, tasks_projects(id,name,color)')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
  if (error || !data) return null
  return (data as any[])
    .filter((row) => row.tasks_projects)
    .map((row) => ({
      id: row.tasks_projects.id,
      name: row.tasks_projects.name,
      color: row.tasks_projects.color || undefined,
      role: row.role as ShareRole,
    }))
}

/** Reloads on window focus so a changed role or a revoked access shows up. */
export function useSharedProjects(userId: string | null | undefined) {
  const [shared, setShared] = useState<SharedProject[]>([])

  const reload = useCallback(async () => {
    if (!userId) return setShared([])
    const next = await querySharedProjects(userId)
    // A network hiccup must not throw the user out of a project they can still open.
    if (next) setShared(next)
  }, [userId])

  useEffect(() => {
    void reload()
    const onFocus = () => void reload()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [reload])

  return { shared, reload }
}

export async function listProjectAccess(projectId: string) {
  const [members, invites] = await Promise.all([
    supabase
      .from('tasks_project_members')
      .select('user_id,email,role')
      .eq('project_id', projectId)
      .order('created_at', { ascending: true }),
    supabase
      .from('tasks_project_invites')
      .select('id,email,role,expires_at')
      .eq('project_id', projectId)
      .is('accepted_at', null)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: true }),
  ])
  if (members.error) throw members.error
  if (invites.error) throw invites.error
  return {
    members: (members.data || []) as ProjectMember[],
    invites: (invites.data || []) as ProjectInvite[],
  }
}

export async function createInviteLink(projectId: string, email: string, role: ShareRole): Promise<string> {
  const { data, error } = await supabase.rpc('tasks_share_create_invite', {
    p_project_id: projectId,
    p_email: email,
    p_role: role,
  })
  if (error) throw error
  // Fragment, not query: the token never reaches server or CDN logs.
  return `${window.location.origin}/invite#token=${(data as { token: string }).token}`
}

export async function resolveInvite(token: string, accept = false): Promise<InviteState> {
  const { data, error } = await supabase.rpc('tasks_share_invite', { p_token: token, p_accept: accept })
  if (error) throw error
  return data as InviteState
}

export async function setMemberRole(projectId: string, userId: string, role: ShareRole) {
  const { error } = await supabase.rpc('tasks_share_set_role', {
    p_project_id: projectId,
    p_user_id: userId,
    p_role: role,
  })
  if (error) throw error
}

export async function revokeMember(projectId: string, userId: string) {
  const { error } = await supabase.rpc('tasks_share_revoke_member', {
    p_project_id: projectId,
    p_user_id: userId,
  })
  if (error) throw error
}

export async function revokeInvite(inviteId: string) {
  const { error } = await supabase.rpc('tasks_share_revoke_invite', { p_invite_id: inviteId })
  if (error) throw error
}
