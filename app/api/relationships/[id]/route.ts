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
  const idx = store.relationships.findIndex((r) => r.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: 'Relationship not found.' }, { status: 404 });
  }

  const [removed] = store.relationships.splice(idx, 1);
  writeAuditLog({
    operator: auth.operator,
    action: 'RELATIONSHIP_DELETED',
    resource_type: 'RELATIONSHIP',
    resource_id: id,
    details: `Removed documented relationship (${removed.relation_type})`,
  });

  return NextResponse.json({ deleted: true });
}
