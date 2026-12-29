import { NextResponse } from 'next/server';
import { query } from '../../../lib/db';
import { authError } from '../../../lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const denied = authError(req);
  if (denied) return denied;

  const conversationId = req.nextUrl.searchParams.get('conversationId');
  if (!conversationId) return NextResponse.json([]);

  const { rows } = await query(
    'SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC',
    [conversationId]
  );
  return NextResponse.json(rows);
}

export async function DELETE(req) {
  const denied = authError(req);
  if (denied) return denied;

  const { id } = await req.json();

  // Re-parent children so the branch stays connected after a delete
  const { rows } = await query('SELECT parent_id FROM messages WHERE id = $1', [id]);
  if (rows.length > 0) {
    await query('UPDATE messages SET parent_id = $1 WHERE parent_id = $2', [rows[0].parent_id, id]);
  }

  await query('DELETE FROM messages WHERE id = $1', [id]);
  return NextResponse.json({ success: true });
}

export async function PUT(req) {
  const denied = authError(req);
  if (denied) return denied;

  const { id, content } = await req.json();
  await query('UPDATE messages SET content = $1 WHERE id = $2', [content, id]);
  return NextResponse.json({ success: true });
}

export async function POST(req) {
  const denied = authError(req);
  if (denied) return denied;

  const { messages } = await req.json();
  if (Array.isArray(messages)) {
    for (const m of messages) {
      await query(
        'INSERT INTO messages (id, conversation_id, parent_id, role, content, created_at) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING',
        [m.id, m.conversation_id, m.parent_id, m.role, m.content, m.created_at]
      );
    }
  }
  return NextResponse.json({ success: true });
}
