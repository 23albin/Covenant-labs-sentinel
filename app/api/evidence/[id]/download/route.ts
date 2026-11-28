import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { getStore } from '@/lib/store';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const store = getStore();
  const record = store.evidence.find((e) => e.id === id);

  if (!record) {
    return NextResponse.json({ error: 'Evidence record not found.' }, { status: 404 });
  }

  const data = store.evidenceBuffers.get(id);
  if (!data) {
    return NextResponse.json(
      { error: 'Evidence file buffer not found in memory session.' },
      { status: 404 }
    );
  }

  writeAuditLog({
    operator: auth.operator,
    action: 'EVIDENCE_DOWNLOADED',
    resource_type: 'EVIDENCE',
    resource_id: id,
    details: `Downloaded evidence file ${record.file_name}`,
  });

  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      'Content-Type': record.mime_type || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${record.file_name}"`,
    },
  });
}
