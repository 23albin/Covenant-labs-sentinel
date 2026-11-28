import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore } from '@/lib/store';
import { ENTITY_TYPES } from '@/lib/validation';
import type { EntityType } from '@/types/sentinel';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const typeFilter = req.nextUrl.searchParams.get('type') || '';
  const caseFilter = req.nextUrl.searchParams.get('case_id') || '';

  let list = store.entities;
  if (typeFilter) list = list.filter((e) => e.entity_type === typeFilter);
  if (caseFilter) list = list.filter((e) => e.case_id === caseFilter);

  const caseMap = new Map(store.cases.map((c) => [c.id, c]));
  const enriched = [...list]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((e) => ({
      ...e,
      case_ref: e.case_id ? caseMap.get(e.case_id)?.case_ref ?? null : null,
    }));

  return NextResponse.json({ entities: enriched });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    entity_type?: string;
    case_id?: string | null;
    personnel_id?: string | null;
    summary?: string;
    risk_tier?: string;
  };

  const name = (body.name ?? '').trim();
  const entityType = (body.entity_type ?? '') as EntityType;
  const riskTier = (body.risk_tier ?? 'Routine') as 'Routine' | 'Elevated' | 'Priority';

  if (name.length < 2 || name.length > 160) {
    return NextResponse.json({ error: 'Entity name must be 2-160 characters.' }, { status: 400 });
  }
  if (!ENTITY_TYPES.includes(entityType)) {
    return NextResponse.json({ error: 'Invalid entity type.' }, { status: 400 });
  }
  if (!['Routine', 'Elevated', 'Priority'].includes(riskTier)) {
    return NextResponse.json({ error: 'Invalid risk tier.' }, { status: 400 });
  }

  const store = getStore();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const created = {
    id,
    name,
    entity_type: entityType,
    case_id: body.case_id || null,
    personnel_id: body.personnel_id || null,
    summary: (body.summary ?? '').trim(),
    risk_tier: riskTier,
    created_at: now,
  };
  store.entities.unshift(created);

  writeAuditLog({
    operator: auth.operator,
    action: 'ENTITY_CREATED',
    resource_type: 'ENTITY',
    resource_id: id,
    details: `Registered ${entityType} entity: ${name}`,
  });

  const caseRef = created.case_id
    ? store.cases.find((c) => c.id === created.case_id)?.case_ref ?? null
    : null;

  return NextResponse.json({ entity: { ...created, case_ref: caseRef } }, { status: 201 });
}
