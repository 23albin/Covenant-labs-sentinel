import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { buildWindowsSentinelExe } from '@/lib/pe-builder';
import { getStore } from '@/lib/store';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const workstationUrl = process.env.APP_URL || req.nextUrl.origin;
  const exeBuffer = buildWindowsSentinelExe({
    workstationName: 'Covenant-Cyber',
    workstationUrl,
    generatedBy: 'Solo Workstation (No Accounts)',
    generatedAt: new Date().toISOString(),
    databaseBackend: 'In-Memory Workspace (No Database)',
    accessMode: 'Single-User Local Mode',
    caseCount: store.cases.length,
    personnelCount: store.personnel.length,
  });

  writeAuditLog({
    operator: auth.operator,
    action: 'WINDOWS_EXE_DOWNLOADED',
    resource_type: 'CLIENT_BINARY',
    details: `Downloaded Windows GUI desktop launcher covenant_cyber_x64.exe (${exeBuffer.byteLength} bytes, target: ${workstationUrl}).`,
  });

  return new NextResponse(new Uint8Array(exeBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="covenant_cyber_x64.exe"',
      'Content-Length': String(exeBuffer.byteLength),
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
