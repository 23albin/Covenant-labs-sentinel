import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore } from '@/lib/store';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req, 'delete');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const store = getStore();
  const idx = store.entities.findIndex((e) => e.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: 'Entity not found.' }, { status: 404 });
  }

  const [removed] = store.entities.splice(idx, 1);
  store.relationships = store.relationships.filter(
    (r) => r.source_entity_id !== id && r.target_entity_id !== id
  );

  writeAuditLog({
    operator: auth.operator,
    action: 'ENTITY_DELETED',
    resource_type: 'ENTITY',
    resource_id: id,
    details: `Deleted entity ${removed.name} (${removed.entity_type})`,
  });

  return NextResponse.json({ deleted: true });
}
