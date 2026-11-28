import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore } from '@/lib/store';
import { validatePersonnelInput, validateSafeImageUrl } from '@/lib/validation';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
  const mode = (req.nextUrl.searchParams.get('mode') || 'all').trim().toLowerCase();

  let list = store.personnel;
  if (q) {
    list = list.filter((p) => {
      if (mode === 'id') return p.assigned_id.toLowerCase().includes(q);
      if (mode === 'name') return p.full_name.toLowerCase().includes(q);
      return (
        p.assigned_id.toLowerCase().includes(q) ||
        p.full_name.toLowerCase().includes(q) ||
        p.organisation.toLowerCase().includes(q) ||
        p.occupation.toLowerCase().includes(q)
      );
    });
  }

  const caseMap = new Map(store.cases.map((c) => [c.id, c]));
  const enriched = [...list]
    .sort((a, b) => a.assigned_id.localeCompare(b.assigned_id))
    .map((p) => {
      const seenCaseIds = new Set<string>();
      const relatedCases = [];
      for (const e of store.entities) {
        if (e.personnel_id === p.id && e.case_id && !seenCaseIds.has(e.case_id)) {
          seenCaseIds.add(e.case_id);
          const c = caseMap.get(e.case_id);
          if (c) {
            relatedCases.push({ id: c.id, case_ref: c.case_ref, title: c.title, status: c.status });
          }
        }
      }
      return { ...p, related_cases: relatedCases };
    });

  return NextResponse.json({ personnel: enriched });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    assigned_id?: string;
    full_name?: string;
    date_of_birth?: string;
    occupation?: string;
    organisation?: string;
    contact_details?: string;
    image_url?: string;
    notes?: string;
  };

  const check = validatePersonnelInput(body);
  if (!check.valid) {
    return NextResponse.json({ error: check.errors.join(' ') }, { status: 400 });
  }

  const imageCheck = validateSafeImageUrl(body.image_url ?? '');
  if (!imageCheck.valid) {
    return NextResponse.json({ error: imageCheck.error }, { status: 400 });
  }

  const assignedId = body.assigned_id!.trim().toUpperCase();
  const store = getStore();
  if (store.personnel.some((p) => p.assigned_id === assignedId)) {
    return NextResponse.json({ error: `Personnel ID ${assignedId} already exists.` }, { status: 409 });
  }

  const fullName = body.full_name!.trim();
  const initials =
    fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'FP';

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  const created = {
    id,
    assigned_id: assignedId,
    full_name: fullName,
    date_of_birth: body.date_of_birth!.trim(),
    occupation: body.occupation!.trim(),
    organisation: body.organisation!.trim(),
    contact_details: body.contact_details!.trim(),
    avatar_initials: initials,
    image_url: imageCheck.normalized,
    notes: (body.notes ?? '').trim(),
    is_fictional: 1,
    created_at: now,
  };

  store.personnel.push(created);

  writeAuditLog({
    operator: auth.operator,
    action: 'PERSONNEL_CREATED',
    resource_type: 'PERSONNEL',
    resource_id: id,
    details: `Added fictional personnel record ${assignedId} (${fullName})`,
  });

  return NextResponse.json({ person: { ...created, related_cases: [] } }, { status: 201 });
}
