'use strict';
/**
 * Direkter Client für die Anthropic Messages API.
 * Modell: claude-sonnet-5-5, max_tokens 250.
 * WICHTIG: temperature wird NIEMALS gesendet — sie ist für Sonnet 5.5 deprecated.
 * Der API-Schlüssel kommt aus der Umgebung (ANTHROPIC_API_KEY).
 * ANTHROPIC_BASE_URL ist nur für lokale Tests überschreibbar (Standard: api.anthropic.com).
 */
const { env } = require('./config');

async function callClaude({ system, messages, model, maxTokens }) {
  const url = `${env.anthropicBaseUrl}/v1/messages`;
  const body = {
    model: model || env.llmModel,
    max_tokens: maxTokens || 250,
    // WICHTIG (3. Dez 2026, live beobachtet): Sonnet 5.5 denkt standardmässig —
    // ohne diese Zeile hat das Modell alle 250 max_tokens als Thinking-Token
    // verbraucht (stop_reason max_tokens, nur ein thinking-Block, text_len 0)
    // und keine einzige Text-Zeile geliefert. 'disabled' lehnt die API mit
    // HTTP 400 ab: Dieses Modell verlangt {"type":"between_tools"} — es denkt
    // nicht vor der Antwort, schreibt nur kurze Updates zwischen Tool-Calls
    // (wir machen keine Tool-Calls, also kein Thinking im Output).
    thinking: { type: 'between_tools' },
    system,
    messages,
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': env.anthropicApiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Anthropic ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  const text = (data.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  // Diagnose: Warum eine Antwort leer ist, muss in den Server-Logs sichtbar sein
  // (kein Schlüssel, keine Nachrichteninhalte — nur Antwort-Metadaten).
  console.log('anthropic response', JSON.stringify({
    model: data.model || body.model,
    stop_reason: data.stop_reason || null,
    content_types: (data.content || []).map((b) => b.type),
    usage: data.usage || null,
    text_len: text.length,
  }));
  return {
    text,
    usage: data.usage || null,
    model: data.model || body.model,
  };
}

// Ein Versuch, dann ein Wiederholungsversuch bei Timeout/5xx.
async function callClaudeWithRetry(args) {
  try {
    return await callClaude(args);
  } catch (err) {
    const retryable = err.name === 'TimeoutError' || !err.status || err.status >= 500;
    if (!retryable) throw err;
    return await callClaude(args);
  }
}

module.exports = { callClaude, callClaudeWithRetry };
