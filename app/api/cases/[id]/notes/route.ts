import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore } from '@/lib/store';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as { content?: string };
  const content = (body.content ?? '').trim();

  if (content.length < 3 || content.length > 2000) {
    return NextResponse.json(
      { error: 'Investigation note must be between 3 and 2000 characters.' },
      { status: 400 }
    );
  }

  const store = getStore();
  const existing = store.cases.find((c) => c.id === id);
  if (!existing) {
    return NextResponse.json({ error: 'Case not found.' }, { status: 404 });
  }

  const now = new Date().toISOString();
  const note = {
    id: crypto.randomUUID(),
    case_id: id,
    author_id: auth.operator.id,
    author_name: auth.operator.full_name,
    content,
    created_at: now,
  };
  store.caseNotes.unshift(note);
  existing.updated_at = now;

  writeAuditLog({
    operator: auth.operator,
    action: 'CASE_NOTE_ADDED',
    resource_type: 'CASE',
    resource_id: id,
    details: `Added investigation note to ${existing.case_ref}`,
  });

  return NextResponse.json({ note }, { status: 201 });
}
