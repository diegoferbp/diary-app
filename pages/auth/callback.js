import { useEffect } from 'react'
import { useRouter } from 'next/router'
import { supabase } from '../../lib/supabase'

// Landing page for the Google OAuth redirect.
// supabase-js reads the session out of the URL asynchronously, so we wait
// for onAuthStateChange rather than assuming getSession() already has it.
export default function AuthCallback() {
  const router = useRouter()

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        router.replace('/diary')
        return
      }

      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session) {
          listener.subscription.unsubscribe()
          router.replace('/diary')
        }
      })

      return () => listener.subscription.unsubscribe()
    })
  }, [])

  return (
    <div className="loading-screen"><div className="spinner" /></div>
  )
}
