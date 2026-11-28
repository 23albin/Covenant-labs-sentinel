import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { verifyFileWithCppCore } from '@/lib/sentinel-bridge';
import { getStore } from '@/lib/store';

export async function POST(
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

  const fileBuf = store.evidenceBuffers.get(id);
  if (!fileBuf) {
    record.integrity_status = 'Mismatch';
    record.last_verified_at = new Date().toISOString();
    return NextResponse.json(
      { error: 'Stored evidence buffer missing from active memory session.' },
      { status: 404 }
    );
  }

  let verified = false;
  let actualSha256 = '';
  let engineUsed = 'Node crypto SHA-256';
  const tmpPath = path.join(os.tmpdir(), `covenant-verify-${crypto.randomUUID()}.bin`);

  try {
    fs.writeFileSync(tmpPath, fileBuf);
    const cppResult = await verifyFileWithCppCore(tmpPath, record.sha256_hash);
    verified = cppResult.verified;
    actualSha256 = cppResult.actualSha256;
    engineUsed = 'SENTINEL CORE C++20 + Node crypto';
  } catch {
    actualSha256 = crypto.createHash('sha256').update(fileBuf).digest('hex');
    verified = actualSha256.toLowerCase() === record.sha256_hash.toLowerCase();
  } finally {
    fs.rmSync(tmpPath, { force: true });
  }

  const now = new Date().toISOString();
  const nextStatus = verified ? 'Verified' : 'Mismatch';
  record.integrity_status = nextStatus;
  record.last_verified_at = now;

  writeAuditLog({
    operator: auth.operator,
    action: 'EVIDENCE_INTEGRITY_VERIFIED',
    resource_type: 'EVIDENCE',
    resource_id: id,
    details: `${engineUsed} check on "${record.title}": status=${nextStatus}. Hash confirms bit-level consistency only.`,
  });

  return NextResponse.json({
    id,
    integrity_status: nextStatus,
    verified,
    expected_sha256: record.sha256_hash,
    actual_sha256: actualSha256,
    engine: engineUsed,
    verified_at: now,
    disclaimer:
      'SHA-256 verification confirms bit-level consistency against the recorded digest; it does not independently prove authenticity or establish legal chain of custody.',
  });
}
