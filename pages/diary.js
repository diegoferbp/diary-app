import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import { supabase } from '../lib/supabase'

// ── Helpers ─────────────────────────────────────────────
function getMoodColors(score) {
  if (!score) return { main: '#8A8799', light: '#A8A5B8', glow: 'rgba(138,135,153,0.2)' }
  if (score <= 3) return { main: '#E05555', light: '#F07070', glow: 'rgba(224,85,85,0.25)' }
  if (score <= 6) return { main: '#E0A855', light: '#F0C070', glow: 'rgba(224,168,85,0.25)' }
  if (score <= 8) return { main: '#55B88A', light: '#70C8A0', glow: 'rgba(85,184,138,0.25)' }
  return       { main: '#3DD68C', light: '#60E0A0', glow: 'rgba(61,214,140,0.25)' }
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('es-CO', {
    day: 'numeric', month: 'long', year: 'numeric'
  })
}

// ── Componentes ─────────────────────────────────────────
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

// ── Página principal ─────────────────────────────────────
export default function DiaryPage() {
  const router = useRouter()
  const [user, setUser]           = useState(null)
  const [entry, setEntry]         = useState('')
  const [loading, setLoading]     = useState(false)
  const [analysis, setAnalysis]   = useState(null)
  const [entries, setEntries]     = useState([])
  const [loadingDB, setLoadingDB] = useState(true)
  const [error, setError]         = useState(null)

  // Verificar sesión al montar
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
          // El JWT valida la identidad del usuario en el servidor
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ entry: entry.trim() }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al analizar')

      setAnalysis(data)
      // Agregar la nueva entrada al inicio de la lista sin recargar todo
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

  // Promedio de mood de los últimos 7 días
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
          <span>Diario</span>
        </div>
        <div className="header-user">
          <span className="user-email">{user.email}</span>
          <button className="btn-logout" onClick={handleLogout}>Salir</button>
        </div>
      </header>

      <main className="diary-main">

        {/* ── Estado emocional ── */}
        <section className="welcome-section">
          <MoodOrb score={avgMood} pulsing={loading} />
          <div className="welcome-text">
            <h2>Hola 👋</h2>
            <p>
              {avgMood
                ? `Estado emocional promedio esta semana: ${avgMood}/10`
                : 'Escribe tu primera entrada y Claude te ayudará a reflexionar.'}
            </p>
          </div>
        </section>

        {/* ── Formulario de entrada ── */}
        <section className="entry-section">
          <label className="entry-label" htmlFor="journal-entry">
            ¿Cómo fue tu día?
          </label>
          <textarea
            id="journal-entry"
            className="entry-textarea"
            value={entry}
            onChange={e => setEntry(e.target.value)}
            placeholder="Escribe libremente aquí. No hay forma incorrecta de hacerlo…"
            rows={6}
            disabled={loading}
          />
          <div className="entry-footer">
            <span className="char-count">{entry.length} caracteres</span>
            <button
              className="btn-analyze"
              onClick={handleAnalyze}
              disabled={loading || entry.trim().length < 10}
            >
              {loading
                ? <><span className="btn-spinner" /> Analizando…</>
                : <>✨ Analizar con Claude</>
              }
            </button>
          </div>
          {error && <div className="error-msg" style={{ marginTop: 16 }}>{error}</div>}
        </section>

        {/* ── Resultado del análisis ── */}
        {analysis && (
          <section className="analysis-section">
            <div className="analysis-card">
              <div className="analysis-header">
                <h3>Reflexión de hoy</h3>
                <div className="analysis-meta">
                  <span className="mood-badge" style={{ color: getMoodColors(analysis.mood_score).main }}>
                    Estado {analysis.mood_score}/10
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

        {/* ── Entradas anteriores ── */}
        <section className="entries-section">
          <h3 className="section-title">
            Entradas anteriores
            <span className="entry-count">{entries.length}</span>
          </h3>

          {loadingDB ? (
            <div className="entries-loading">Cargando entradas…</div>
          ) : entries.length === 0 ? (
            <div className="entries-empty">
              Aún no hay entradas. ¡Escribe tu primera reflexión!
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
