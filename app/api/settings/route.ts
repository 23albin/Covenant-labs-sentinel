import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import {
  ALLOWED_JARVIS_MODELS,
  ALLOWED_JARVIS_PROVIDERS,
  isServerGeminiKeyConfigured,
} from '@/lib/jarvis-config';
import { getStore, resetStore } from '@/lib/store';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const settings: Record<string, string> = {};
  for (const r of store.settings) settings[r.key] = r.value;
  return NextResponse.json({
    settings,
    rows: store.settings,
    server_gemini_key_configured: isServerGeminiKeyConfigured(),
  });
}

export async function PATCH(req: NextRequest) {
  const auth = requireAuth(req, 'admin');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as Record<string, string>;
  const allowedKeys = new Set([
    'classification_banner',
    'max_upload_mb',
    'rate_limit_rpm',
    'cpp_engine_enabled',
    'jarvis_provider',
    'jarvis_model',
  ]);

  const store = getStore();
  const now = new Date().toISOString();
  const updatedKeys: string[] = [];

  for (const [k, v] of Object.entries(body)) {
    if (!allowedKeys.has(k)) continue;
    const val = String(v).trim().slice(0, 120);
    if (k === 'jarvis_provider' && !ALLOWED_JARVIS_PROVIDERS.has(val)) {
      return NextResponse.json(
        { error: 'Invalid AI provider selection. Allowed: gemini, offline.' },
        { status: 400 }
      );
    }
    if (k === 'jarvis_model' && !ALLOWED_JARVIS_MODELS.has(val)) {
      return NextResponse.json(
        { error: 'Unsupported model selection. Allowed: gemini-4-hydrogen, gemini-3.1-flash-lite.' },
        { status: 400 }
      );
    }

    const existing = store.settings.find((s) => s.key === k);
    if (existing) {
      existing.value = val;
      existing.updated_by = auth.operator.email;
      existing.updated_at = now;
    } else {
      store.settings.push({
        key: k,
        value: val,
        updated_by: auth.operator.email,
        updated_at: now,
      });
    }
    updatedKeys.push(`${k}=${val.slice(0, 40)}`);
  }

  if (updatedKeys.length === 0) {
    return NextResponse.json({ error: 'No valid setting keys supplied.' }, { status: 400 });
  }

  writeAuditLog({
    operator: auth.operator,
    action: 'SYSTEM_SETTINGS_UPDATED',
    resource_type: 'SETTINGS',
    details: `Updated system settings: ${updatedKeys.join(', ')}`,
  });

  return NextResponse.json({
    rows: store.settings,
    server_gemini_key_configured: isServerGeminiKeyConfigured(),
  });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'admin');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as { action?: string };
  if (body.action !== 'reset') {
    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  }

  const fresh = resetStore();
  const settings: Record<string, string> = {};
  for (const r of fresh.settings) settings[r.key] = r.value;
  return NextResponse.json({
    reset: true,
    settings,
    rows: fresh.settings,
    server_gemini_key_configured: isServerGeminiKeyConfigured(),
  });
}
