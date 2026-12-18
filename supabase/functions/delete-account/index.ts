// Deletes the calling user's account and, through ON DELETE CASCADE, all of their data.
// The caller is identified only by their own access token; the service role key never leaves this function.
// Deploy: supabase functions deploy delete-account   (verify_jwt = true in config.toml)
import { createClient } from 'npm:@supabase/supabase-js@2.89.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Missing authorization' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!serviceRoleKey) {
    console.error('delete-account: SUPABASE_SERVICE_ROLE_KEY is not available')
    return json({ error: 'Account deletion is temporarily unavailable' }, 503)
  }

  try {
    // Resolve the user from their own token (checked against Auth, so revoked sessions fail here).
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const { data: { user }, error: userError } = await userClient.auth.getUser()
    if (userError || !user) return json({ error: 'Unauthorized' }, 401)

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    // Hard delete: every user-owned table references auth.users ON DELETE CASCADE
    // (shared-task authorship and accepted invites are ON DELETE SET NULL).
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id, false)
    if (deleteError) {
      console.error('delete-account: deleteUser failed', user.id, deleteError.message)
      return json({ error: 'Could not delete the account' }, 500)
    }

    console.log('delete-account: deleted user', user.id)
    return json({ deleted: true })
  } catch (err) {
    console.error('delete-account error:', err)
    return json({ error: 'Internal error' }, 500)
  }
})
