import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore } from '@/lib/store';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const caseId = req.nextUrl.searchParams.get('case_id') || '';

  let list = store.relationships;
  if (caseId) list = list.filter((r) => r.case_id === caseId);

  const entityMap = new Map(store.entities.map((e) => [e.id, e]));
  const caseMap = new Map(store.cases.map((c) => [c.id, c]));

  const enriched = [...list]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((r) => {
      const s = entityMap.get(r.source_entity_id);
      const t = entityMap.get(r.target_entity_id);
      return {
        ...r,
        source_name: s?.name ?? r.source_entity_id,
        source_type: s?.entity_type,
        target_name: t?.name ?? r.target_entity_id,
        target_type: t?.entity_type,
        case_ref: r.case_id ? caseMap.get(r.case_id)?.case_ref ?? null : null,
      };
    });

  return NextResponse.json({ relationships: enriched });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    source_entity_id?: string;
    target_entity_id?: string;
    relation_type?: string;
    description?: string;
    confidence?: string;
    weight?: number;
    case_id?: string | null;
  };

  if (!body.source_entity_id || !body.target_entity_id) {
    return NextResponse.json({ error: 'Source and target entities are required.' }, { status: 400 });
  }
  if (body.source_entity_id === body.target_entity_id) {
    return NextResponse.json(
      { error: 'Self-referential relationships are not permitted.' },
      { status: 400 }
    );
  }
  const relationType = (body.relation_type ?? '').trim();
  const description = (body.description ?? '').trim();
  const confidence = (body.confidence ?? 'Corroborated') as
    | 'Verified'
    | 'Corroborated'
    | 'Unconfirmed';
  const weight = Number(body.weight ?? 1.0);

  if (relationType.length < 2 || description.length < 3) {
    return NextResponse.json(
      { error: 'Relationship type and description are required.' },
      { status: 400 }
    );
  }
  if (!['Verified', 'Corroborated', 'Unconfirmed'].includes(confidence)) {
    return NextResponse.json({ error: 'Invalid confidence level.' }, { status: 400 });
  }
  if (!Number.isFinite(weight) || weight <= 0 || weight > 10) {
    return NextResponse.json({ error: 'Weight must be between 0.1 and 10.0.' }, { status: 400 });
  }

  const store = getStore();
  const src = store.entities.find((e) => e.id === body.source_entity_id);
  const dst = store.entities.find((e) => e.id === body.target_entity_id);
  if (!src || !dst) {
    return NextResponse.json({ error: 'Referenced entity not found.' }, { status: 404 });
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const created = {
    id,
    source_entity_id: src.id,
    target_entity_id: dst.id,
    relation_type: relationType,
    description,
    confidence,
    weight,
    case_id: body.case_id || null,
    created_by: auth.operator.full_name,
    created_at: now,
  };
  store.relationships.unshift(created);

  writeAuditLog({
    operator: auth.operator,
    action: 'RELATIONSHIP_CREATED',
    resource_type: 'RELATIONSHIP',
    resource_id: id,
    details: `Linked ${src.name} -[${relationType}]-> ${dst.name}`,
  });

  const caseRef = created.case_id
    ? store.cases.find((c) => c.id === created.case_id)?.case_ref ?? null
    : null;

  return NextResponse.json(
    {
      relationship: {
        ...created,
        source_name: src.name,
        source_type: src.entity_type,
        target_name: dst.name,
        target_type: dst.entity_type,
        case_ref: caseRef,
      },
    },
    { status: 201 }
  );
}
