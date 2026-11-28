import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { extractFileMetadata, type ExtractedFileMetadata } from '@/lib/evidence-metadata';
import { SAMPLE_EVIDENCE_PRESETS } from '@/lib/sample-evidence';
import { getStore, type EvidenceStoreRecord } from '@/lib/store';
import { validateEvidenceUpload } from '@/lib/validation';

function resolveMetadata(ev: EvidenceStoreRecord, buf?: Buffer): ExtractedFileMetadata | null {
  if (ev.metadata) return ev.metadata;
  if (ev.metadata_json) {
    try {
      return JSON.parse(ev.metadata_json) as ExtractedFileMetadata;
    } catch {
      // fall through
    }
  }
  if (buf) {
    return extractFileMetadata(ev.file_name, ev.mime_type, buf);
  }
  return null;
}

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const store = getStore();
  const caseId = req.nextUrl.searchParams.get('case_id') || '';
  const caseMap = new Map(store.cases.map((c) => [c.id, c]));

  const items = store.evidence
    .filter((ev) => !caseId || ev.case_id === caseId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((ev) => {
      const versions = store.evidenceVersions
        .filter((v) => v.evidence_id === ev.id)
        .sort((a, b) => b.version - a.version);
      const buf = store.evidenceBuffers.get(ev.id);
      const metadata = resolveMetadata(ev, buf);
      return {
        ...ev,
        case_ref: ev.case_id ? caseMap.get(ev.case_id)?.case_ref ?? null : null,
        versions,
        metadata,
      };
    });

  const samplePresets = SAMPLE_EVIDENCE_PRESETS.map((p) => ({
    id: p.id,
    title: p.title,
    description: p.description,
    file_name: p.file_name,
    default_case_ref: p.default_case_ref,
  }));

  return NextResponse.json({ evidence: items, sample_presets: samplePresets });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'write');
  if ('error' in auth) return auth.error;

  const contentType = req.headers.get('content-type') || '';
  const store = getStore();
  const now = new Date().toISOString();

  // Handle 1-click Sample Evidence Preset Ingestion via JSON
  if (contentType.includes('application/json')) {
    const body = (await req.json().catch(() => ({}))) as {
      sample_id?: string;
      case_id?: string | null;
    };
    const preset = SAMPLE_EVIDENCE_PRESETS.find((p) => p.id === body.sample_id);
    if (!preset) {
      return NextResponse.json({ error: 'Unknown sample evidence preset.' }, { status: 400 });
    }

    let resolvedCaseId = body.case_id || null;
    if (!resolvedCaseId) {
      const matchedCase = store.cases.find((c) => c.case_ref === preset.default_case_ref);
      resolvedCaseId = matchedCase?.id ?? null;
    }

    const buf = Buffer.from(preset.content, 'utf8');
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const metadata = extractFileMetadata(preset.file_name, preset.mime_type, buf);
    const id = crypto.randomUUID();

    store.evidenceBuffers.set(id, buf);

    const record: EvidenceStoreRecord = {
      id,
      case_id: resolvedCaseId,
      title: preset.title,
      description: preset.description,
      file_name: preset.file_name,
      mime_type: preset.mime_type,
      file_size: buf.byteLength,
      storage_path: `memory://${id}_v1_${preset.file_name}`,
      sha256_hash: sha256,
      version: 1,
      integrity_status: 'Verified',
      last_verified_at: now,
      uploaded_by: auth.operator.full_name,
      created_at: now,
      metadata_json: JSON.stringify(metadata),
      metadata,
    };
    store.evidence.unshift(record);

    const ver = {
      id: crypto.randomUUID(),
      evidence_id: id,
      version: 1,
      file_name: preset.file_name,
      file_size: buf.byteLength,
      sha256_hash: sha256,
      note: 'Imported synthetic training sample',
      created_by: auth.operator.full_name,
      created_at: now,
    };
    store.evidenceVersions.unshift(ver);

    writeAuditLog({
      operator: auth.operator,
      action: 'SAMPLE_EVIDENCE_IMPORTED',
      resource_type: 'EVIDENCE',
      resource_id: id,
      details: `Imported sample "${preset.file_name}" (${buf.byteLength} B), SHA-256=${sha256.slice(0, 16)}...`,
    });

    const caseRef = resolvedCaseId
      ? store.cases.find((c) => c.id === resolvedCaseId)?.case_ref ?? null
      : null;

    return NextResponse.json(
      { evidence: { ...record, case_ref: caseRef, versions: [ver], metadata } },
      { status: 201 }
    );
  }

  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: 'Expected multipart form-data upload.' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Evidence file is required.' }, { status: 400 });
  }

  const title = String(formData.get('title') ?? '').trim();
  const description = String(formData.get('description') ?? '').trim();
  const caseId = String(formData.get('case_id') ?? '').trim() || null;
  const existingEvidenceId = String(formData.get('evidence_id') ?? '').trim() || null;
  const versionNote = String(formData.get('note') ?? 'Uploaded evidence artifact').trim();

  if (title.length < 3 && !existingEvidenceId) {
    return NextResponse.json(
      { error: 'Evidence title must be at least 3 characters.' },
      { status: 400 }
    );
  }

  const check = validateEvidenceUpload(file.name, file.size);
  if (!check.valid) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const mimeType = file.type || 'application/octet-stream';
  const metadata = extractFileMetadata(check.safeName, mimeType, buf);

  if (existingEvidenceId) {
    const existing = store.evidence.find((e) => e.id === existingEvidenceId);
    if (!existing) {
      return NextResponse.json({ error: 'Target evidence record not found.' }, { status: 404 });
    }
    const nextVersion = existing.version + 1;
    store.evidenceBuffers.set(existingEvidenceId, buf);

    existing.file_name = check.safeName;
    existing.mime_type = mimeType;
    existing.file_size = buf.byteLength;
    existing.storage_path = `memory://${existingEvidenceId}_v${nextVersion}_${check.safeName}`;
    existing.sha256_hash = sha256;
    existing.version = nextVersion;
    existing.integrity_status = 'Verified';
    existing.last_verified_at = now;
    existing.metadata_json = JSON.stringify(metadata);
    existing.metadata = metadata;

    store.evidenceVersions.unshift({
      id: crypto.randomUUID(),
      evidence_id: existingEvidenceId,
      version: nextVersion,
      file_name: check.safeName,
      file_size: buf.byteLength,
      sha256_hash: sha256,
      note: versionNote,
      created_by: auth.operator.full_name,
      created_at: now,
    });

    writeAuditLog({
      operator: auth.operator,
      action: 'EVIDENCE_VERSION_UPLOADED',
      resource_type: 'EVIDENCE',
      resource_id: existingEvidenceId,
      details: `Uploaded v${nextVersion} (${check.safeName}), SHA-256=${sha256.slice(0, 16)}...`,
    });

    const versions = store.evidenceVersions
      .filter((v) => v.evidence_id === existingEvidenceId)
      .sort((a, b) => b.version - a.version);
    const caseRef = existing.case_id
      ? store.cases.find((c) => c.id === existing.case_id)?.case_ref ?? null
      : null;

    return NextResponse.json(
      { evidence: { ...existing, case_ref: caseRef, versions, metadata } },
      { status: 201 }
    );
  }

  const id = crypto.randomUUID();
  store.evidenceBuffers.set(id, buf);

  const record: EvidenceStoreRecord = {
    id,
    case_id: caseId,
    title,
    description: description || 'Digital evidence record ingested with SHA-256 digest.',
    file_name: check.safeName,
    mime_type: mimeType,
    file_size: buf.byteLength,
    storage_path: `memory://${id}_v1_${check.safeName}`,
    sha256_hash: sha256,
    version: 1,
    integrity_status: 'Verified',
    last_verified_at: now,
    uploaded_by: auth.operator.full_name,
    created_at: now,
    metadata_json: JSON.stringify(metadata),
    metadata,
  };
  store.evidence.unshift(record);

  const ver = {
    id: crypto.randomUUID(),
    evidence_id: id,
    version: 1,
    file_name: check.safeName,
    file_size: buf.byteLength,
    sha256_hash: sha256,
    note: versionNote,
    created_by: auth.operator.full_name,
    created_at: now,
  };
  store.evidenceVersions.unshift(ver);

  writeAuditLog({
    operator: auth.operator,
    action: 'EVIDENCE_UPLOADED',
    resource_type: 'EVIDENCE',
    resource_id: id,
    details: `Uploaded "${title}" (${check.safeName}, ${buf.byteLength} B), SHA-256=${sha256.slice(0, 16)}...`,
  });

  const caseRef = caseId ? store.cases.find((c) => c.id === caseId)?.case_ref ?? null : null;
  return NextResponse.json(
    { evidence: { ...record, case_ref: caseRef, versions: [ver], metadata } },
    { status: 201 }
  );
}
