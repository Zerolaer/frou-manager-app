import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { isNativeApp } from '@/platform/nativeApp'

/**
 * URL and anon key come only from Vite env. Missing values fail in every mode
 * so a clone without `.env` cannot talk to a hardcoded production project.
 */

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copy .env.example to .env and fill in your project keys.'
  )
}

/**
 * Loose table typing until `supabase gen types` is wired.
 */
const supabase: SupabaseClient<any, 'public', any> = createClient(
  supabaseUrl,
  supabaseAnonKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // Tokens in the URL are applied by consumeAuthRedirectFromUrl (web) and completeAuthFromDeepLink
      // (native), which only accept a sign-in this device started. See authFlow.ts.
      detectSessionInUrl: false,
      // Native: frovo:// deep links can be opened by any app or website, so the app only
      // accepts a PKCE code (useless without the verifier stored here), never raw tokens.
      flowType: isNativeApp() ? 'pkce' : 'implicit',
    },
  }
)

export { supabase }
