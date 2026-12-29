import { streamLLM } from "@/lib/llm";
import { query } from "@/lib/db";
import { redis } from "@/lib/redis";
import { authError } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Keep the function short enough for every Vercel plan; the LLM stream itself
// aborts gracefully a little before this limit.
export const maxDuration = 60;

const encoder = new TextEncoder();
const sse = (payload) => `data: ${JSON.stringify(payload)}\n\n`;

export async function POST(req) {
  const denied = authError(req);
  if (denied) return denied;

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const {
    messages = [],
    userMsgId,
    botMsgId,
    parentId,
    conversationId,
    apiKey,
    model,
  } = body;

  if (!apiKey) {
    return Response.json({ error: "Missing API key" }, { status: 400 });
  }
  if (!botMsgId) {
    return Response.json({ error: "Missing botMsgId" }, { status: 400 });
  }

  const userMsg = messages.length > 0 ? messages[messages.length - 1] : null;

  // Persist the user turn (skipped when "retrying" a bot message) and the empty
  // bot placeholder before streaming starts.
  if (userMsg && userMsg.role === "user" && userMsgId) {
    await query(
      "INSERT INTO messages (id, conversation_id, parent_id, role, content, created_at) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING",
      [userMsgId, conversationId, parentId, "user", userMsg.content, Date.now()]
    );
  }
  await query(
    "INSERT INTO messages (id, conversation_id, parent_id, role, content, created_at) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING",
    [botMsgId, conversationId, userMsgId || parentId, "assistant", "", Date.now() + 1]
  );

  const channel = `msg:${botMsgId}:channel`;
  const publish = (payload) => {
    if (!redis) return;
    try {
      redis.publish(channel, payload).catch(() => {});
    } catch { /* streaming does not depend on Redis */ }
  };

  const stream = new ReadableStream({
    async start(controller) {
      let fullText = "";
      let clientGone = false;

      const sendRaw = (frame) => {
        if (clientGone) return;
        try {
          controller.enqueue(encoder.encode(frame));
        } catch {
          clientGone = true;
        }
      };
      const send = (payload) => sendRaw(sse(payload));

      try {
        for await (const chunk of streamLLM({
          apiKey,
          model,
          messages,
          signal: req.signal,
          timeoutMs: 55000,
        })) {
          fullText += chunk;
          send(chunk);
          publish(JSON.stringify(chunk));
        }
      } catch (err) {
        const message = err.name === "AbortError"
          ? "\n\n[Error: request timed out or was cancelled]"
          : `\n\n[Error: ${err.message}]`;
        fullText += message;
        send(message);
        publish(JSON.stringify(message));
      } finally {
        await query("UPDATE messages SET content = $1 WHERE id = $2", [fullText, botMsgId]);
        publish("[DONE]");
        sendRaw("data: [DONE]\n\n");
        try {
          controller.close();
        } catch { /* already closed */ }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
