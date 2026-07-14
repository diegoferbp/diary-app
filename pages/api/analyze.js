/**
 * POST /api/analyze
 *
 * Security flow:
 * 1. The client sends its Supabase JWT in the Authorization header
 * 2. We validate the JWT with the Service Role Key (server only)
 * 3. We call Claude with the user's history as context
 * 4. We save the result to Supabase
 * 5. We return the analysis to the client
 *
 * We never expose ANTHROPIC_API_KEY or SUPABASE_SERVICE_ROLE_KEY to the client.
 */

import { createClient } from '@supabase/supabase-js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  // ── 1. Validate JWT ────────────────────────────────────
  const authHeader = req.headers.authorization
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication token required' })
  }
  const token = authHeader.replace('Bearer ', '')

  // Client with Service Role Key — only used server-side to validate and save
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: { user }, error: authError } = await supabase.auth.getUser(token)
  if (authError || !user) {
    return res.status(401).json({ error: 'Invalid or expired token' })
  }

  // ── 2. Validate input ──────────────────────────────────
  const { entry } = req.body
  if (!entry || entry.trim().length < 10) {
    return res.status(400).json({ error: 'The entry must be at least 10 characters long' })
  }

  // ── 3. Build context from recent entries ───────────────
  // We only send the last 5 to avoid spending extra tokens
  const { data: pastEntries } = await supabase
    .from('entries')
    .select('content, mood_score, themes, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(5)

  const context = pastEntries?.length > 0
    ? pastEntries.map(e =>
        `[${new Date(e.created_at).toLocaleDateString('en-US')}] ` +
        `Mood: ${e.mood_score}/10. ` +
        `Themes: ${e.themes?.join(', ') || 'none detected'}. ` +
        `Entry: ${e.content.slice(0, 150)}…`
      ).join('\n')
    : 'No previous entries — this is the user\'s first day.'

  // ── 4. Call Claude ──────────────────────────────────────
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
        content: `You are an empathetic and insightful journaling companion. Analyze today's journal entry and respond ONLY with a JSON object (no markdown, no extra text) with exactly these fields:

{
  "mood_score": <integer 1-10, where 1=very bad, 10=excellent>,
  "themes": <array of 2-3 short strings with the main themes>,
  "emotional_tone": <a single word describing the emotional tone>,
  "claude_response": <2-3 warm, empathetic sentences responding to the entry>,
  "reflection_question": <a reflective question to help the user go deeper>
}

User's recent history:
${context}

Today's entry:
${entry.trim()}

Respond ONLY with the JSON.`,
      }],
    }),
  })

  if (!claudeRes.ok) {
    const errData = await claudeRes.json()
    console.error('Claude API error:', errData)
    return res.status(502).json({ error: 'Failed to connect to Claude' })
  }

  const claudeData = await claudeRes.json()
  const rawText = claudeData.content?.[0]?.text || ''

  // Parse JSON — Claude may occasionally add extra text
  let analysis
  try {
    analysis = JSON.parse(rawText)
  } catch {
    const match = rawText.match(/\{[\s\S]*\}/)
    if (!match) return res.status(500).json({ error: 'Unexpected response from Claude' })
    analysis = JSON.parse(match[0])
  }

  // ── 5. Save to Supabase ─────────────────────────────────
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
    return res.status(500).json({ error: 'Failed to save the entry' })
  }

  // ── 6. Return the full analysis to the client ──────────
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
