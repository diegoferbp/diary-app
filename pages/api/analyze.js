/**
 * POST /api/analyze
 *
 * Flujo de seguridad:
 * 1. El cliente envía su JWT de Supabase en el header Authorization
 * 2. Validamos el JWT con la Service Role Key (solo servidor)
 * 3. Llamamos a Claude con el historial del usuario como contexto
 * 4. Guardamos el resultado en Supabase
 * 5. Retornamos el análisis al cliente
 *
 * Nunca exponemos ANTHROPIC_API_KEY ni SUPABASE_SERVICE_ROLE_KEY al cliente.
 */

import { createClient } from '@supabase/supabase-js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  // ── 1. Validar JWT ─────────────────────────────────────
  const authHeader = req.headers.authorization
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token de autenticación requerido' })
  }
  const token = authHeader.replace('Bearer ', '')

  // Cliente con Service Role Key — solo usado server-side para validar y guardar
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: { user }, error: authError } = await supabase.auth.getUser(token)
  if (authError || !user) {
    return res.status(401).json({ error: 'Token inválido o expirado' })
  }

  // ── 2. Validar input ───────────────────────────────────
  const { entry } = req.body
  if (!entry || entry.trim().length < 10) {
    return res.status(400).json({ error: 'La entrada debe tener al menos 10 caracteres' })
  }

  // ── 3. Construir contexto con entradas recientes ────────
  // Solo enviamos las últimas 5 para no gastar tokens de más
  const { data: pastEntries } = await supabase
    .from('entries')
    .select('content, mood_score, themes, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(5)

  const context = pastEntries?.length > 0
    ? pastEntries.map(e =>
        `[${new Date(e.created_at).toLocaleDateString('es-CO')}] ` +
        `Mood: ${e.mood_score}/10. ` +
        `Temas: ${e.themes?.join(', ') || 'sin detectar'}. ` +
        `Entrada: ${e.content.slice(0, 150)}…`
      ).join('\n')
    : 'Sin entradas previas — es el primer día del usuario.'

  // ── 4. Llamar a Claude ─────────────────────────────────
  const claudeRes = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 1000,
      messages: [{
        role: 'user',
        content: `Eres un compañero de diario empático y perspicaz. Analiza la entrada de diario de hoy y responde ÚNICAMENTE con un objeto JSON (sin markdown, sin texto adicional) con exactamente estos campos:

{
  "mood_score": <entero 1-10, donde 1=muy mal, 10=excelente>,
  "themes": <array de 2-3 strings cortos con los temas principales>,
  "emotional_tone": <una sola palabra que describa el tono emocional>,
  "claude_response": <2-3 frases cálidas y empáticas respondiendo a la entrada>,
  "reflection_question": <una pregunta reflexiva que ayude al usuario a profundizar>
}

Historial reciente del usuario:
${context}

Entrada de hoy:
${entry.trim()}

Responde ÚNICAMENTE con el JSON.`,
      }],
    }),
  })

  if (!claudeRes.ok) {
    const errData = await claudeRes.json()
    console.error('Claude API error:', errData)
    return res.status(502).json({ error: 'Error al conectar con Claude' })
  }

  const claudeData = await claudeRes.json()
  const rawText = claudeData.content?.[0]?.text || ''

  // Parsear JSON — Claude puede ocasionalmente agregar texto extra
  let analysis
  try {
    analysis = JSON.parse(rawText)
  } catch {
    const match = rawText.match(/\{[\s\S]*\}/)
    if (!match) return res.status(500).json({ error: 'Respuesta inesperada de Claude' })
    analysis = JSON.parse(match[0])
  }

  // ── 5. Guardar en Supabase ─────────────────────────────
  const { data: saved, error: dbError } = await supabase
    .from('entries')
    .insert({
      user_id:             user.id,
      content:             entry.trim(),
      mood_score:          analysis.mood_score,
      themes:              analysis.themes,
      emotional_tone:      analysis.emotional_tone,
      claude_response:     analysis.claude_response,
      reflection_question: analysis.reflection_question,
    })
    .select()
    .single()

  if (dbError) {
    console.error('DB error:', dbError)
    return res.status(500).json({ error: 'Error al guardar la entrada' })
  }

  // ── 6. Retornar análisis completo al cliente ───────────
  res.status(200).json({
    id:                  saved.id,
    created_at:          saved.created_at,
    content:             saved.content,
    mood_score:          analysis.mood_score,
    themes:              analysis.themes,
    emotional_tone:      analysis.emotional_tone,
    claude_response:     analysis.claude_response,
    reflection_question: analysis.reflection_question,
  })
}
