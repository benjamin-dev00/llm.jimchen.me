import { NextResponse } from 'next/server';
import { query } from '../../../lib/db';
import { authError } from '../../../lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const denied = authError(req);
  if (denied) return denied;

  const url = new URL(req.url);
  const offset = parseInt(url.searchParams.get('offset') || '0', 10);
  const limit = parseInt(url.searchParams.get('limit') || '10', 10);

  const { rows } = await query(
    'SELECT * FROM conversations ORDER BY created_at DESC LIMIT $1 OFFSET $2',
    [limit, offset]
  );
  return NextResponse.json(rows);
}

export async function POST(req) {
  const denied = authError(req);
  if (denied) return denied;

  const { id, title } = await req.json();
  await query(
    'INSERT INTO conversations (id, title, created_at) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING',
    [id, title || 'New Conversation', Date.now()]
  );
  return NextResponse.json({ success: true });
}

export async function DELETE(req) {
  const denied = authError(req);
  if (denied) return denied;

  const { id } = await req.json();
  await query('DELETE FROM messages WHERE conversation_id = $1', [id]);
  await query('DELETE FROM conversations WHERE id = $1', [id]);
  return NextResponse.json({ success: true });
}
