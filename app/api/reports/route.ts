import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore, type IntelligenceReportStoreRecord } from '@/lib/store';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const caseMap = new Map(store.cases.map((c) => [c.id, c]));

  const reports = [...store.reports]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((r) => {
      const c = caseMap.get(r.case_id);
      return {
        ...r,
        case_ref: c?.case_ref,
        case_title: c?.title,
        attached_evidence_ids: r.attached_evidence_ids ?? [],
      };
    });

  return NextResponse.json({ reports });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    case_id?: string;
    title?: string;
    analyst_observations?: string;
    source_references?: string;
    uncertainty_limitations?: string;
    attached_evidence_ids?: string[];
  };

  if (!body.case_id) {
    return NextResponse.json({ error: 'Target case is required.' }, { status: 400 });
  }
  const title = (body.title ?? '').trim();
  const observations = (body.analyst_observations ?? '').trim();
  const sources = (body.source_references ?? '').trim();
  const uncertainty = (body.uncertainty_limitations ?? '').trim();
  const attachedIds = Array.isArray(body.attached_evidence_ids)
    ? body.attached_evidence_ids.filter((id) => typeof id === 'string' && id.length > 0)
    : [];

  if (
    title.length < 4 ||
    observations.length < 10 ||
    sources.length < 4 ||
    uncertainty.length < 10
  ) {
    return NextResponse.json(
      { error: 'Title, observations, source references, and uncertainty/limitations are required.' },
      { status: 400 }
    );
  }

  const store = getStore();
  const caseRow = store.cases.find((c) => c.id === body.case_id);
  if (!caseRow) {
    return NextResponse.json({ error: 'Selected case not found.' }, { status: 404 });
  }

  const id = crypto.randomUUID();
  const reportRef = `IR-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
  const now = new Date().toISOString();

  const record: IntelligenceReportStoreRecord = {
    id,
    case_id: caseRow.id,
    report_ref: reportRef,
    title,
    analyst_observations: observations,
    source_references: sources,
    uncertainty_limitations: uncertainty,
    attached_evidence_ids_json: JSON.stringify(attachedIds),
    attached_evidence_ids: attachedIds,
    generated_by: auth.operator.full_name,
    created_at: now,
  };
  store.reports.unshift(record);

  writeAuditLog({
    operator: auth.operator,
    action: 'REPORT_GENERATED',
    resource_type: 'REPORT',
    resource_id: id,
    details: `Generated Covenant-Cyber report ${reportRef} for case ${caseRow.case_ref} (${attachedIds.length} evidence attached)`,
  });

  return NextResponse.json(
    {
      report: {
        ...record,
        case_ref: caseRow.case_ref,
        case_title: caseRow.title,
      },
    },
    { status: 201 }
  );
}
