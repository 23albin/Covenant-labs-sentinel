import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getStore } from '@/lib/store';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'audit');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const action = (req.nextUrl.searchParams.get('action') || '').trim().toLowerCase();
  const resource = (req.nextUrl.searchParams.get('resource') || '').trim();

  let logs = store.auditLogs;
  if (action) {
    logs = logs.filter((l) => l.action.toLowerCase().includes(action));
  }
  if (resource) {
    logs = logs.filter((l) => l.resource_type === resource);
  }

  return NextResponse.json({
    logs: [...logs].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 200),
  });
}
