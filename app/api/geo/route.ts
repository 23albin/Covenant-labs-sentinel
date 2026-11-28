import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore } from '@/lib/store';
import { GEO_CATEGORIES, validateCoordinates } from '@/lib/validation';
import type { GeoCategory } from '@/types/sentinel';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const caseId = req.nextUrl.searchParams.get('case_id') || '';
  const caseMap = new Map(store.cases.map((c) => [c.id, c]));

  const markers = store.geoMarkers
    .filter((m) => !caseId || m.case_id === caseId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((m) => ({
      ...m,
      case_ref: m.case_id ? caseMap.get(m.case_id)?.case_ref ?? null : null,
      linked_events: m.case_id
        ? store.timelineEvents
            .filter((t) => t.case_id === m.case_id)
            .sort((a, b) => a.event_timestamp.localeCompare(b.event_timestamp))
            .map((t) => ({ id: t.id, title: t.title, event_timestamp: t.event_timestamp }))
        : [],
    }));

  const routes = store.geoRoutes
    .filter((r) => !caseId || r.case_id === caseId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((r) => ({
      ...r,
      case_ref: r.case_id ? caseMap.get(r.case_id)?.case_ref ?? null : null,
    }));

  return NextResponse.json({ markers, routes });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    kind?: 'marker' | 'route';
    case_id?: string | null;
    title?: string;
    name?: string;
    category?: string;
    latitude?: number;
    longitude?: number;
    precision_note?: string;
    description?: string;
    waypoints?: [number, number][];
  };

  const store = getStore();
  const now = new Date().toISOString();

  if (body.kind === 'route') {
    const name = (body.name ?? '').trim();
    const description = (body.description ?? '').trim();
    const waypoints = Array.isArray(body.waypoints) ? body.waypoints : [];
    if (name.length < 3 || waypoints.length < 2) {
      return NextResponse.json(
        { error: 'Route name and at least 2 waypoints are required.' },
        { status: 400 }
      );
    }
    for (const wp of waypoints) {
      if (!Array.isArray(wp) || wp.length !== 2) {
        return NextResponse.json({ error: 'Invalid waypoint coordinate pair.' }, { status: 400 });
      }
      const check = validateCoordinates(Number(wp[0]), Number(wp[1]));
      if (!check.valid) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
    }

    const id = crypto.randomUUID();
    const route = {
      id,
      case_id: body.case_id || null,
      name,
      description: description || 'User-provided planning route.',
      waypoints,
      created_by: auth.operator.full_name,
      created_at: now,
    };
    store.geoRoutes.unshift(route);

    writeAuditLog({
      operator: auth.operator,
      action: 'GEO_ROUTE_CREATED',
      resource_type: 'GEO_ROUTE',
      resource_id: id,
      details: `Added planning route "${name}" (${waypoints.length} waypoints)`,
    });

    const caseRef = route.case_id
      ? store.cases.find((c) => c.id === route.case_id)?.case_ref ?? null
      : null;

    return NextResponse.json({ route: { ...route, case_ref: caseRef } }, { status: 201 });
  }

  // Marker creation
  const title = (body.title ?? '').trim();
  const category = (body.category ?? 'Incident Zone') as GeoCategory;
  const lat = Number(body.latitude);
  const lng = Number(body.longitude);
  const description = (body.description ?? '').trim();

  if (title.length < 3 || description.length < 5) {
    return NextResponse.json(
      { error: 'Marker title and description are required.' },
      { status: 400 }
    );
  }
  if (!GEO_CATEGORIES.includes(category)) {
    return NextResponse.json({ error: 'Invalid marker category.' }, { status: 400 });
  }
  const coordCheck = validateCoordinates(lat, lng);
  if (!coordCheck.valid) {
    return NextResponse.json({ error: coordCheck.error }, { status: 400 });
  }

  const precisionNote =
    (body.precision_note ?? '').trim() || 'Approximate / Fictional Training Coordinates (±5 km)';

  const id = crypto.randomUUID();
  const marker = {
    id,
    case_id: body.case_id || null,
    title,
    category,
    latitude: lat,
    longitude: lng,
    precision_note: precisionNote,
    description,
    created_at: now,
  };
  store.geoMarkers.unshift(marker);

  writeAuditLog({
    operator: auth.operator,
    action: 'GEO_MARKER_CREATED',
    resource_type: 'GEO_MARKER',
    resource_id: id,
    details: `Placed ${category} marker "${title}" at approx (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
  });

  const caseRef = marker.case_id
    ? store.cases.find((c) => c.id === marker.case_id)?.case_ref ?? null
    : null;

  return NextResponse.json({ marker: { ...marker, case_ref: caseRef } }, { status: 201 });
}
