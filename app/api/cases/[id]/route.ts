import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore } from '@/lib/store';
import { CASE_PRIORITIES, CASE_STATUSES } from '@/lib/validation';
import type { CasePriority, CaseStatus } from '@/types/sentinel';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const store = getStore();
  const caseRow = store.cases.find((c) => c.id === id);

  if (!caseRow) {
    return NextResponse.json({ error: 'Case not found.' }, { status: 404 });
  }

  const notes = store.caseNotes
    .filter((n) => n.case_id === id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const entities = store.entities.filter((e) => e.case_id === id);
  const evidence = store.evidence.filter((e) => e.case_id === id);
  const timeline = store.timelineEvents
    .filter((t) => t.case_id === id)
    .sort((a, b) => a.event_timestamp.localeCompare(b.event_timestamp));

  return NextResponse.json({ case: caseRow, notes, entities, evidence, timeline });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const store = getStore();
  const existing = store.cases.find((c) => c.id === id);
  if (!existing) {
    return NextResponse.json({ error: 'Case not found.' }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    title?: string;
    description?: string;
    status?: string;
    priority?: string;
  };

  const title = body.title !== undefined ? body.title.trim() : existing.title;
  const description =
    body.description !== undefined ? body.description.trim() : existing.description;
  const status = (body.status ?? existing.status) as CaseStatus;
  const priority = (body.priority ?? existing.priority) as CasePriority;

  if (title.length < 3 || description.length < 5) {
    return NextResponse.json({ error: 'Invalid title or description length.' }, { status: 400 });
  }
  if (!CASE_STATUSES.includes(status) || !CASE_PRIORITIES.includes(priority)) {
    return NextResponse.json({ error: 'Invalid status or priority value.' }, { status: 400 });
  }

  existing.title = title;
  existing.description = description;
  existing.status = status;
  existing.priority = priority;
  existing.updated_at = new Date().toISOString();

  writeAuditLog({
    operator: auth.operator,
    action: 'CASE_UPDATED',
    resource_type: 'CASE',
    resource_id: id,
    details: `Updated case ${existing.case_ref} (status=${status}, priority=${priority})`,
  });

  return NextResponse.json({ case: existing });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req, 'delete');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const store = getStore();
  const idx = store.cases.findIndex((c) => c.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: 'Case not found.' }, { status: 404 });
  }

  const [removed] = store.cases.splice(idx, 1);
  store.caseNotes = store.caseNotes.filter((n) => n.case_id !== id);
  writeAuditLog({
    operator: auth.operator,
    action: 'CASE_DELETED',
    resource_type: 'CASE',
    resource_id: id,
    details: `Deleted case ${removed.case_ref}`,
  });

  return NextResponse.json({ deleted: true });
}
