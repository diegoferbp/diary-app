import { createClient } from '@supabase/supabase-js'

// Client for the browser — uses the Anon Key (safe to expose)
// Supabase RLS guarantees the user can only access their own data
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
)
