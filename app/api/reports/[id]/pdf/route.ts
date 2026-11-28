import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { buildIntelligenceReportPdf } from '@/lib/pdf-builder';
import { getStore } from '@/lib/store';
import type { EvidenceRecord } from '@/types/sentinel';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const store = getStore();
  const report = store.reports.find((r) => r.id === id);

  if (!report) {
    return NextResponse.json({ error: 'Report not found.' }, { status: 404 });
  }

  const caseRecord = store.cases.find((c) => c.id === report.case_id);
  if (!caseRecord) {
    return NextResponse.json({ error: 'Associated case not found.' }, { status: 404 });
  }

  const entities = store.entities.filter((e) => e.case_id === caseRecord.id);
  const entityMap = new Map(store.entities.map((e) => [e.id, e]));

  const relationships = store.relationships
    .filter((r) => r.case_id === caseRecord.id)
    .map((r) => ({
      ...r,
      source_name: entityMap.get(r.source_entity_id)?.name ?? r.source_entity_id,
      target_name: entityMap.get(r.target_entity_id)?.name ?? r.target_entity_id,
    }));

  const timeline = store.timelineEvents
    .filter((t) => t.case_id === caseRecord.id)
    .sort((a, b) => a.event_timestamp.localeCompare(b.event_timestamp));

  const evidenceMap = new Map<string, EvidenceRecord>();
  for (const ev of store.evidence.filter((e) => e.case_id === caseRecord.id)) {
    evidenceMap.set(ev.id, ev);
  }
  const attachedIds = report.attached_evidence_ids ?? [];
  for (const evId of attachedIds) {
    if (!evidenceMap.has(evId)) {
      const found = store.evidence.find((e) => e.id === evId);
      if (found) evidenceMap.set(found.id, found);
    }
  }
  const evidence = Array.from(evidenceMap.values());

  const pdfBuffer = buildIntelligenceReportPdf({
    report,
    caseRecord,
    entities,
    relationships,
    timeline,
    evidence,
  });

  writeAuditLog({
    operator: auth.operator,
    action: 'REPORT_PDF_EXPORTED',
    resource_type: 'REPORT',
    resource_id: id,
    details: `Exported PDF dossier ${report.report_ref} (${pdfBuffer.byteLength} bytes)`,
  });

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${report.report_ref}.pdf"`,
    },
  });
}
