import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore } from '@/lib/store';
import { validatePersonnelInput, validateSafeImageUrl } from '@/lib/validation';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const store = getStore();
  const existing = store.personnel.find((p) => p.id === id);
  if (!existing) {
    return NextResponse.json({ error: 'Personnel record not found.' }, { status: 404 });
  }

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

  const merged = {
    assigned_id: (body.assigned_id ?? existing.assigned_id).trim().toUpperCase(),
    full_name: (body.full_name ?? existing.full_name).trim(),
    date_of_birth: (body.date_of_birth ?? existing.date_of_birth).trim(),
    occupation: (body.occupation ?? existing.occupation).trim(),
    organisation: (body.organisation ?? existing.organisation).trim(),
    contact_details: (body.contact_details ?? existing.contact_details).trim(),
    image_url: body.image_url !== undefined ? body.image_url : existing.image_url,
    notes: body.notes !== undefined ? body.notes.trim() : existing.notes,
  };

  const check = validatePersonnelInput(merged);
  if (!check.valid) {
    return NextResponse.json({ error: check.errors.join(' ') }, { status: 400 });
  }

  const imageCheck = validateSafeImageUrl(merged.image_url);
  if (!imageCheck.valid) {
    return NextResponse.json({ error: imageCheck.error }, { status: 400 });
  }

  if (store.personnel.some((p) => p.assigned_id === merged.assigned_id && p.id !== id)) {
    return NextResponse.json(
      { error: `Assigned ID ${merged.assigned_id} is already assigned to another subject.` },
      { status: 409 }
    );
  }

  const initials =
    merged.full_name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'FP';

  const prevAssignedId = existing.assigned_id;
  existing.assigned_id = merged.assigned_id;
  existing.full_name = merged.full_name;
  existing.date_of_birth = merged.date_of_birth;
  existing.occupation = merged.occupation;
  existing.organisation = merged.organisation;
  existing.contact_details = merged.contact_details;
  existing.avatar_initials = initials;
  existing.image_url = imageCheck.normalized;
  existing.notes = merged.notes;

  const idChanged = merged.assigned_id !== prevAssignedId;
  writeAuditLog({
    operator: auth.operator,
    action: idChanged ? 'PERSONNEL_ID_ASSIGNED' : 'PERSONNEL_UPDATED',
    resource_type: 'PERSONNEL',
    resource_id: id,
    details: idChanged
      ? `Reassigned ID ${prevAssignedId} -> ${merged.assigned_id} for ${merged.full_name}`
      : `Updated fictional personnel record ${merged.assigned_id} (${merged.full_name})`,
  });

  const caseMap = new Map(store.cases.map((c) => [c.id, c]));
  const relatedCases = store.entities
    .filter((e) => e.personnel_id === id && e.case_id)
    .map((e) => caseMap.get(e.case_id!))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .map((c) => ({ id: c.id, case_ref: c.case_ref, title: c.title, status: c.status }));

  return NextResponse.json({ person: { ...existing, related_cases: relatedCases } });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req, 'delete');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const store = getStore();
  const idx = store.personnel.findIndex((p) => p.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: 'Personnel record not found.' }, { status: 404 });
  }

  const [removed] = store.personnel.splice(idx, 1);
  store.personnelPhotos.delete(id);

  writeAuditLog({
    operator: auth.operator,
    action: 'PERSONNEL_DELETED',
    resource_type: 'PERSONNEL',
    resource_id: id,
    details: `Deleted fictional personnel record ${removed.assigned_id}`,
  });

  return NextResponse.json({ deleted: true });
}
