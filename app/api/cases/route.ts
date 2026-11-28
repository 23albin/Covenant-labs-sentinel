import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore } from '@/lib/store';
import { validateCaseInput } from '@/lib/validation';
import type { CasePriority, CaseStatus } from '@/types/sentinel';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const statusFilter = req.nextUrl.searchParams.get('status') || '';
  const query = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();

  let list = store.cases;
  if (statusFilter) {
    list = list.filter((c) => c.status === statusFilter);
  }
  if (query) {
    list = list.filter(
      (c) =>
        c.case_ref.toLowerCase().includes(query) ||
        c.title.toLowerCase().includes(query) ||
        c.description.toLowerCase().includes(query)
    );
  }

  const enriched = [...list]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map((c) => ({
      ...c,
      entity_count: store.entities.filter((e) => e.case_id === c.id).length,
      evidence_count: store.evidence.filter((ev) => ev.case_id === c.id).length,
    }));

  return NextResponse.json({ cases: enriched });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    case_ref?: string;
    title?: string;
    description?: string;
    status?: string;
    priority?: string;
  };

  const validation = validateCaseInput(body);
  if (!validation.valid) {
    return NextResponse.json({ error: validation.errors.join(' ') }, { status: 400 });
  }

  const store = getStore();
  const duplicate = store.cases.find((c) => c.case_ref === validation.normalizedRef);
  if (duplicate) {
    return NextResponse.json(
      { error: `Case reference ${validation.normalizedRef} already exists.` },
      { status: 409 }
    );
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const created = {
    id,
    case_ref: validation.normalizedRef,
    title: body.title!.trim(),
    description: body.description!.trim(),
    status: body.status as CaseStatus,
    priority: body.priority as CasePriority,
    assigned_operator_id: null,
    assigned_operator_name: null,
    created_at: now,
    updated_at: now,
  };

  store.cases.unshift(created);

  writeAuditLog({
    operator: auth.operator,
    action: 'CASE_CREATED',
    resource_type: 'CASE',
    resource_id: id,
    details: `Created case ${validation.normalizedRef}: ${created.title}`,
  });

  return NextResponse.json({ case: created }, { status: 201 });
}
