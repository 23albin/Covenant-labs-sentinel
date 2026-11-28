import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import {
  getJarvisConfigFromStore,
  JARVIS_AVAILABLE_MODELS,
  runJarvisAssistant,
} from '@/lib/jarvis-ai';
import { getStore } from '@/lib/store';
import type { JarvisMessage, JarvisStatusPayload } from '@/types/sentinel';

function buildJarvisStatus(): JarvisStatusPayload {
  const store = getStore();
  const cfg = getJarvisConfigFromStore();
  const openStatuses = new Set(['Open', 'Active', 'Under Review']);

  return {
    provider: cfg.provider,
    effective_mode: cfg.effectiveMode,
    model: cfg.model,
    available_models: JARVIS_AVAILABLE_MODELS,
    server_key_configured: cfg.serverKeyConfigured,
    app_version: '0.1.0',
    storage_mode: 'In-Memory RAM (No Database)',
    backup_status: 'None (Ephemeral In-Memory Session)',
    stats: {
      total_cases: store.cases.length,
      open_cases: store.cases.filter((c) => openStatuses.has(c.status)).length,
      closed_cases: store.cases.filter((c) => c.status === 'Closed').length,
      verified_evidence: store.evidence.filter((e) => e.integrity_status === 'Verified').length,
      total_evidence: store.evidence.length,
      total_indicators: store.indicators.length,
      timeline_events: store.timelineEvents.length,
      audit_events: store.auditLogs.length,
    },
  };
}

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  return NextResponse.json({
    status: buildJarvisStatus(),
    messages: store.jarvisHistory,
  });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as { message?: string };
  const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';

  if (!rawMessage) {
    return NextResponse.json(
      { error: 'Please provide a query or command for JARVIS.' },
      { status: 400 }
    );
  }
  if (rawMessage.length > 2000) {
    return NextResponse.json(
      { error: 'Query exceeds the 2,000-character workstation prompt limit.' },
      { status: 400 }
    );
  }

  const store = getStore();
  const cfg = getJarvisConfigFromStore();
  const now = new Date().toISOString();

  const userMessage: JarvisMessage = {
    id: crypto.randomUUID(),
    role: 'user',
    content: rawMessage,
    timestamp: now,
    mode: cfg.effectiveMode,
  };

  const result = await runJarvisAssistant({
    message: rawMessage,
    history: store.jarvisHistory,
    role: auth.operator.role,
  });

  const assistantMessage: JarvisMessage = {
    id: crypto.randomUUID(),
    role: 'assistant',
    content: result.content,
    timestamp: new Date().toISOString(),
    mode: result.mode,
    model: result.model,
    tool_traces: result.tool_traces,
    citations: result.citations,
    pending_action: result.pending_action,
    error: result.error,
  };

  store.jarvisHistory.push(userMessage, assistantMessage);
  if (store.jarvisHistory.length > 60) {
    store.jarvisHistory = store.jarvisHistory.slice(-60);
  }

  writeAuditLog({
    operator: auth.operator,
    action: 'JARVIS_QUERY',
    resource_type: 'JARVIS',
    resource_id: assistantMessage.id,
    details: `JARVIS (${result.mode}/${result.model}) answered query using ${result.tool_traces.length} inspection tool(s)`,
  });

  return NextResponse.json({
    userMessage,
    assistantMessage,
    status: buildJarvisStatus(),
  });
}

export async function DELETE(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const cfg = getJarvisConfigFromStore();
  store.jarvisPendingActions.clear();
  store.jarvisHistory = [
    {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: 'Good day, operator. JARVIS is online. How may I assist you?',
      timestamp: new Date().toISOString(),
      mode: cfg.effectiveMode,
      citations: ['COVENANT-CYBER', 'NEXUS SENTINEL'],
    },
  ];

  writeAuditLog({
    operator: auth.operator,
    action: 'JARVIS_HISTORY_CLEARED',
    resource_type: 'JARVIS',
    details: 'Operator cleared JARVIS conversation buffer.',
  });

  return NextResponse.json({
    cleared: true,
    messages: store.jarvisHistory,
    status: buildJarvisStatus(),
  });
}
