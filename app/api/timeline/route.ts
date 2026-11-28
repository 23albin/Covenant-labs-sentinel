import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { analyzeTimelineWithCppCore } from '@/lib/sentinel-bridge';
import { getStore } from '@/lib/store';
import { analyzeTimelineConsistency, type TimelineAuditInput } from '@/lib/timeline-audit';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const caseId = req.nextUrl.searchParams.get('case_id') || '';
  const fromDate = req.nextUrl.searchParams.get('from') || '';
  const toDate = req.nextUrl.searchParams.get('to') || '';
  const maxDate = toDate ? `${toDate}T23:59:59Z` : '';

  const caseMap = new Map(store.cases.map((c) => [c.id, c]));
  const entityMap = new Map(store.entities.map((e) => [e.id, e]));
  const evidenceMap = new Map(store.evidence.map((ev) => [ev.id, ev]));

  const events: (TimelineAuditInput & Record<string, unknown>)[] = store.timelineEvents
    .filter((t) => {
      if (caseId && t.case_id !== caseId) return false;
      if (fromDate && t.event_timestamp < fromDate) return false;
      if (maxDate && t.event_timestamp > maxDate) return false;
      return true;
    })
    .sort((a, b) => a.event_timestamp.localeCompare(b.event_timestamp))
    .map((t) => {
      const c = t.case_id ? caseMap.get(t.case_id) : undefined;
      const ent = t.entity_id ? entityMap.get(t.entity_id) : undefined;
      const ev = t.evidence_id ? evidenceMap.get(t.evidence_id) : undefined;
      return {
        ...t,
        case_ref: c?.case_ref ?? null,
        case_created_at: c?.created_at ?? null,
        entity_name: ent?.name ?? null,
        evidence_title: ev?.title ?? null,
        evidence_created_at: ev?.created_at ?? null,
      };
    });

  const epochs = events
    .map((ev) => Math.floor(new Date(ev.event_timestamp).getTime() / 1000))
    .filter((n) => Number.isFinite(n));

  let cppMetrics = null;
  if (epochs.length > 0) {
    try {
      cppMetrics = await analyzeTimelineWithCppCore(epochs);
    } catch {
      cppMetrics = null;
    }
  }

  const timestampAudit = analyzeTimelineConsistency(events);

  return NextResponse.json({
    events,
    cpp_metrics: cppMetrics,
    timestamp_audit: timestampAudit,
  });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    case_id?: string | null;
    event_timestamp?: string;
    title?: string;
    description?: string;
    entity_id?: string | null;
    evidence_id?: string | null;
  };

  const title = (body.title ?? '').trim();
  const description = (body.description ?? '').trim();
  const rawTs = (body.event_timestamp ?? '').trim();
  const parsedDate = new Date(rawTs);

  if (title.length < 3 || description.length < 5) {
    return NextResponse.json(
      { error: 'Timeline title and description are required.' },
      { status: 400 }
    );
  }
  if (!rawTs || Number.isNaN(parsedDate.getTime())) {
    return NextResponse.json({ error: 'Valid event timestamp is required.' }, { status: 400 });
  }

  const store = getStore();
  const id = crypto.randomUUID();
  const isoTs = parsedDate.toISOString();
  const now = new Date().toISOString();

  const record = {
    id,
    case_id: body.case_id || null,
    event_timestamp: isoTs,
    title,
    description,
    entity_id: body.entity_id || null,
    evidence_id: body.evidence_id || null,
    created_by: auth.operator.full_name,
    created_at: now,
  };
  store.timelineEvents.push(record);

  writeAuditLog({
    operator: auth.operator,
    action: 'TIMELINE_EVENT_ADDED',
    resource_type: 'TIMELINE',
    resource_id: id,
    details: `Recorded chronological event "${title}" at ${isoTs}`,
  });

  const c = record.case_id ? store.cases.find((x) => x.id === record.case_id) : undefined;
  const ent = record.entity_id ? store.entities.find((x) => x.id === record.entity_id) : undefined;
  const ev = record.evidence_id
    ? store.evidence.find((x) => x.id === record.evidence_id)
    : undefined;

  return NextResponse.json(
    {
      event: {
        ...record,
        case_ref: c?.case_ref ?? null,
        entity_name: ent?.name ?? null,
        evidence_title: ev?.title ?? null,
      },
    },
    { status: 201 }
  );
}
