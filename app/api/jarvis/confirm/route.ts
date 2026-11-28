import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getJarvisConfigFromStore } from '@/lib/jarvis-ai';
import { executeConfirmedJarvisAction } from '@/lib/jarvis-tools';
import { getStore } from '@/lib/store';
import type { JarvisMessage } from '@/types/sentinel';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    action_id?: string;
    approved?: boolean;
  };

  const actionId = typeof body.action_id === 'string' ? body.action_id.trim() : '';
  if (!actionId || typeof body.approved !== 'boolean') {
    return NextResponse.json(
      { error: 'Missing required fields: action_id and approved boolean.' },
      { status: 400 }
    );
  }

  const outcome = executeConfirmedJarvisAction({
    action_id: actionId,
    approved: body.approved,
    role: auth.operator.role,
  });

  if (!outcome.ok) {
    return NextResponse.json(
      { error: outcome.message, action: outcome.action },
      { status: outcome.statusCode ?? 400 }
    );
  }

  const store = getStore();
  const cfg = getJarvisConfigFromStore();
  const confirmationReply: JarvisMessage = {
    id: crypto.randomUUID(),
    role: 'assistant',
    content: outcome.message,
    timestamp: new Date().toISOString(),
    mode: cfg.effectiveMode,
    tool_traces: [
      {
        tool: 'operator_confirmation',
        summary: body.approved ? 'Committed approved action' : 'Cancelled proposed action',
        record_count: 1,
      },
    ],
    citations: outcome.action ? [outcome.action.case_ref] : [],
  };

  store.jarvisHistory.push(confirmationReply);

  return NextResponse.json({
    ok: true,
    message: outcome.message,
    action: outcome.action,
    assistantMessage: confirmationReply,
    messages: store.jarvisHistory,
  });
}
