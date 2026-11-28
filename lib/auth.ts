import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { OperatorRole } from '@/types/sentinel';
import { getStore } from './store';

export interface WorkstationUser {
  id: string;
  full_name: string;
  email: string;
  role: OperatorRole;
  department: string;
  status: 'Active';
}

export const SOLO_USER: WorkstationUser = {
  id: 'local-solo-user',
  full_name: 'Solo Workstation',
  email: 'local@covenant-cyber',
  role: 'Administrator',
  department: 'Single-User Local Session',
  status: 'Active',
};

// Simple in-memory sliding window rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, limitPerMin = 600): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= limitPerMin) {
    return false;
  }
  bucket.count += 1;
  return true;
}

export function requireAuth(
  req: NextRequest,
  _requiredPermission: 'read' | 'write' | 'delete' | 'admin' | 'audit' = 'read'
): { operator: WorkstationUser } | { error: NextResponse } {
  void _requiredPermission;
  const ipKey = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`api:${ipKey}`, 600)) {
    return {
      error: NextResponse.json({ error: 'Rate limit exceeded. Try again shortly.' }, { status: 429 }),
    };
  }
  return { operator: SOLO_USER };
}

export function writeAuditLog(params: {
  operator: Pick<WorkstationUser, 'id' | 'email' | 'role'> | null;
  action: string;
  resource_type: string;
  resource_id?: string | null;
  details: string;
}): void {
  const store = getStore();
  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    operator_id: params.operator?.id ?? SOLO_USER.id,
    operator_email: params.operator?.email ?? SOLO_USER.email,
    operator_role: params.operator?.role ?? SOLO_USER.role,
    action: params.action,
    resource_type: params.resource_type,
    resource_id: params.resource_id ?? null,
    details: params.details,
    created_at: new Date().toISOString(),
  });
  if (store.auditLogs.length > 500) {
    store.auditLogs.length = 500;
  }
}
