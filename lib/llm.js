// lib/llm.js

const GEMINI_API_ENDPOINT = (process.env.LLM_API_BASE || 'https://generativelanguage.googleapis.com/v1beta/models').replace(/\/$/, '');

/**
 * Streams a Gemini response and yields plain text chunks as they arrive.
 * Works on serverless runtimes because everything happens inside the request.
 */
export async function* streamLLM({
  apiKey,
  model = 'gemini-3-flash-preview',
  messages,
  thinkingLevel = 'low', // 'minimal' | 'low' | 'medium' | 'high'
  signal,
  timeoutMs = 55000,
}) {
  // Map standard messages (role/content) to Gemini's format.
  // Gemini has no dedicated "system" role, so system prompts travel as user turns.
  const formattedMessages = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

  const systemPrompt = messages
    .filter((m) => m.role === 'system' && m.content?.trim())
    .map((m) => m.content.trim())
    .join('\n\n');

  const payload = {
    contents: formattedMessages,
    generationConfig: {
      thinkingConfig: { thinkingLevel },
    },
  };
  if (systemPrompt) payload.systemInstruction = { parts: [{ text: systemPrompt }] };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });

  try {
    const url = `${GEMINI_API_ENDPOINT}/${model}:streamGenerateContent?alt=sse`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      let detail = res.statusText;
      try {
        const body = await res.text();
        detail = body.slice(0, 400) || res.statusText;
      } catch { /* ignore */ }
      throw new Error(`API Error ${res.status}: ${detail}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.trim().startsWith('data:')) continue;
        const dataStr = line.replace(/^data:\s*/, '').trim();
        if (!dataStr || dataStr === '[DONE]') continue;

        try {
          const data = JSON.parse(dataStr);
          for (const part of data.candidates?.[0]?.content?.parts || []) {
            if (!part.text || part.thought) continue;
            yield part.text;
          }
        } catch { /* partial chunk, ignore */ }
      }
    }
  } finally {
    clearTimeout(timeoutId);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

// Callback style wrapper (kept for backwards compatibility)
export async function callLLM({ apiKey, model, messages, thinkingLevel, onChunk, onDone, onError }) {
  try {
    let fullText = '';
    for await (const chunk of streamLLM({ apiKey, model, messages, thinkingLevel })) {
      fullText += chunk;
      if (onChunk) await onChunk(chunk);
    }
    if (onDone) await onDone(fullText);
    return fullText;
  } catch (error) {
    if (onError) await onError(error);
    throw error;
  }
}
