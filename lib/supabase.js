import { createClient } from '@supabase/supabase-js'

// Cliente para el navegador — usa la Anon Key (segura para exponer)
// RLS en Supabase garantiza que el usuario solo accede a sus propios datos
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
)
