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
  const kind = req.nextUrl.searchParams.get('kind') || 'marker';
  const store = getStore();

  if (kind === 'route') {
    const idx = store.geoRoutes.findIndex((r) => r.id === id);
    if (idx === -1) return NextResponse.json({ error: 'Route not found.' }, { status: 404 });
    const [removed] = store.geoRoutes.splice(idx, 1);
    writeAuditLog({
      operator: auth.operator,
      action: 'GEO_ROUTE_DELETED',
      resource_type: 'GEO_ROUTE',
      resource_id: id,
      details: `Deleted planning route "${removed.name}"`,
    });
    return NextResponse.json({ deleted: true });
  }

  const idx = store.geoMarkers.findIndex((m) => m.id === id);
  if (idx === -1) return NextResponse.json({ error: 'Marker not found.' }, { status: 404 });
  const [removed] = store.geoMarkers.splice(idx, 1);

  writeAuditLog({
    operator: auth.operator,
    action: 'GEO_MARKER_DELETED',
    resource_type: 'GEO_MARKER',
    resource_id: id,
    details: `Deleted marker "${removed.title}"`,
  });
  return NextResponse.json({ deleted: true });
}
