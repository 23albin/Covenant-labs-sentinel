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
  const idx = store.timelineEvents.findIndex((t) => t.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: 'Timeline event not found.' }, { status: 404 });
  }

  const [removed] = store.timelineEvents.splice(idx, 1);
  writeAuditLog({
    operator: auth.operator,
    action: 'TIMELINE_EVENT_DELETED',
    resource_type: 'TIMELINE',
    resource_id: id,
    details: `Deleted timeline event "${removed.title}"`,
  });

  return NextResponse.json({ deleted: true });
}
