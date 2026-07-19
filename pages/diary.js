import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import { supabase } from '../lib/supabase'

// ── Helpers ──────────────────────────────────────────────
function getMoodColors(score) {
  if (!score) return { main: '#8A8799', light: '#A8A5B8', glow: 'rgba(138,135,153,0.2)' }
  if (score <= 3) return { main: '#E05555', light: '#F07070', glow: 'rgba(224,85,85,0.25)' }
  if (score <= 6) return { main: '#E0A855', light: '#F0C070', glow: 'rgba(224,168,85,0.25)' }
  if (score <= 8) return { main: '#55B88A', light: '#70C8A0', glow: 'rgba(85,184,138,0.25)' }
  return       { main: '#3DD68C', light: '#60E0A0', glow: 'rgba(61,214,140,0.25)' }
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-US', {
    day: 'numeric', month: 'long', year: 'numeric'
  })
}

// ── Components ───────────────────────────────────────────
function MoodOrb({ score, pulsing }) {
  const c = getMoodColors(score)
  return (
    <div
      className={`mood-orb${pulsing ? ' pulsing' : ''}`}
      style={{ '--orb-color': c.main, '--orb-light': c.light, '--orb-glow': c.glow }}
    >
      {score || '?'}
    </div>
  )
}

function EntryCard({ entry }) {
  const c = getMoodColors(entry.mood_score)
  return (
    <div className="entry-card">
      <div className="entry-card-header">
        <span className="entry-mood-dot" style={{ background: c.main }} />
        <span className="entry-date">{formatDate(entry.created_at)}</span>
        <span className="entry-mood-score">{entry.mood_score}/10</span>
      </div>

      <p className="entry-content">
        {entry.content.length > 180 ? entry.content.slice(0, 180) + '…' : entry.content}
      </p>

      {entry.themes?.length > 0 && (
        <div className="themes-row">
          {entry.themes.map(t => <span key={t} className="theme-tag">{t}</span>)}
        </div>
      )}

      {entry.reflection_question && (
        <p className="entry-reflection">💭 {entry.reflection_question}</p>
      )}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────
export default function DiaryPage() {
  const router = useRouter()
  const [user, setUser]           = useState(null)
  const [entry, setEntry]         = useState('')
  const [loading, setLoading]     = useState(false)
  const [analysis, setAnalysis]   = useState(null)
  const [entries, setEntries]     = useState([])
  const [loadingDB, setLoadingDB] = useState(true)
  const [error, setError]         = useState(null)

  // Check session on mount
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) { router.push('/'); return }
      setUser(session.user)
      fetchEntries(session.user.id)
    })
  }, [])

  async function fetchEntries(userId) {
    const { data } = await supabase
      .from('entries')
      .select('*')
      .eq('user_id', userId)
      .eq('hidden', false)
      .order('created_at', { ascending: false })
      .limit(30)
    setEntries(data || [])
    setLoadingDB(false)
  }

  async function handleAnalyze() {
    if (!entry.trim() || loading) return
    setLoading(true)
    setError(null)
    setAnalysis(null)

    const { data: { session } } = await supabase.auth.getSession()

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // The JWT validates the user's identity on the server
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ entry: entry.trim() }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Analysis failed')

      setAnalysis(data)
      // Add the new entry to the top of the list without reloading everything
      setEntries(prev => [data, ...prev])
      setEntry('')
    } catch (err) {
      setError(err.message)
    }

    setLoading(false)
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    router.push('/')
  }

  // Average mood over the last 7 days
  const recentEntries = entries.slice(0, 7).filter(e => e.mood_score)
  const avgMood = recentEntries.length > 0
    ? Math.round(recentEntries.reduce((sum, e) => sum + e.mood_score, 0) / recentEntries.length)
    : null

  if (!user) {
    return <div className="loading-screen"><div className="spinner" /></div>
  }

  return (
    <div className="diary-page">

      {/* ── Header ── */}
      <header className="diary-header">
        <div className="header-brand">
          <span>📓</span>
          <span>Diary</span>
        </div>
        <div className="header-user">
          <span className="user-email">{user.email}</span>
          <button className="btn-logout" onClick={handleLogout}>Log out</button>
        </div>
      </header>

      <main className="diary-main">

        {/* ── Emotional state ── */}
        <section className="welcome-section">
          <MoodOrb score={avgMood} pulsing={loading} />
          <div className="welcome-text">
            <h2>Hi 👋</h2>
            <p>
              {avgMood
                ? `Average mood this week: ${avgMood}/10`
                : 'Write your first entry and Claude will help you reflect.'}
            </p>
          </div>
        </section>

        {/* ── Entry form ── */}
        <section className="entry-section">
          <label className="entry-label" htmlFor="journal-entry">
            How was your day?
          </label>
          <textarea
            id="journal-entry"
            className="entry-textarea"
            value={entry}
            onChange={e => setEntry(e.target.value)}
            placeholder="Write freely here. There's no wrong way to do it…"
            rows={6}
            disabled={loading}
          />
          <div className="entry-footer">
            <span className="char-count">{entry.length} characters</span>
            <button
              className="btn-analyze"
              onClick={handleAnalyze}
              disabled={loading || entry.trim().length < 10}
            >
              {loading
                ? <><span className="btn-spinner" /> Analyzing…</>
                : <>✨ Analyze with Claude</>
              }
            </button>
          </div>
          {error && <div className="error-msg" style={{ marginTop: 16 }}>{error}</div>}
        </section>

        {/* ── Analysis result ── */}
        {analysis && (
          <section className="analysis-section">
            <div className="analysis-card">
              <div className="analysis-header">
                <h3>Today's reflection</h3>
                <div className="analysis-meta">
                  <span className="mood-badge" style={{ color: getMoodColors(analysis.mood_score).main }}>
                    Mood {analysis.mood_score}/10
                  </span>
                  {analysis.emotional_tone && (
                    <span className="tone-badge">{analysis.emotional_tone}</span>
                  )}
                </div>
              </div>

              {analysis.themes?.length > 0 && (
                <div className="themes-row">
                  {analysis.themes.map(t => <span key={t} className="theme-tag">{t}</span>)}
                </div>
              )}

              <div className="claude-response">
                <p>{analysis.claude_response}</p>
              </div>

              {analysis.reflection_question && (
                <div className="reflection-box">
                  <span className="reflection-icon">💭</span>
                  <p>{analysis.reflection_question}</p>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ── Past entries ── */}
        <section className="entries-section">
          <h3 className="section-title">
            Past entries
            <span className="entry-count">{entries.length}</span>
          </h3>

          {loadingDB ? (
            <div className="entries-loading">Loading entries…</div>
          ) : entries.length === 0 ? (
            <div className="entries-empty">
              No entries yet. Write your first reflection!
            </div>
          ) : (
            <div className="entries-grid">
              {entries.map(e => <EntryCard key={e.id} entry={e} />)}
            </div>
          )}
        </section>

      </main>
    </div>
  )
}
