'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, FileCode2, ShieldAlert, Upload } from 'lucide-react';
import { formatBytes } from '@/lib/analytics';
import { apiDownloadBlob, apiFetch } from '@/lib/api-client';
import { hasRolePermission } from '@/lib/validation';
import type { CaseRecord, EvidenceRecord, OperatorRole } from '@/types/sentinel';

interface EvidenceViewProps {
  operatorRole: OperatorRole;
}

interface SamplePresetItem {
  id: string;
  title: string;
  description: string;
  file_name: string;
  default_case_ref: string;
}

export default function EvidenceView({ operatorRole }: EvidenceViewProps) {
  const canWrite = hasRolePermission(operatorRole, 'write');

  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [samplePresets, setSamplePresets] = useState<SamplePresetItem[]>([]);
  const [selectedSampleId, setSelectedSampleId] = useState('');
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [selected, setSelected] = useState<EvidenceRecord | null>(null);
  const [verifyFeedback, setVerifyFeedback] = useState<string>('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // Upload form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [caseId, setCaseId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [importingSample, setImportingSample] = useState(false);

  const selectedIdRef = useRef<string | null>(null);
  const selectEvidence = useCallback((ev: EvidenceRecord | null) => {
    selectedIdRef.current = ev?.id ?? null;
    setSelected(ev);
  }, []);

  const loadEvidence = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [evRes, caseRes] = await Promise.all([
        apiFetch<{ evidence: EvidenceRecord[]; sample_presets?: SamplePresetItem[] }>(
          '/api/evidence'
        ),
        apiFetch<{ cases: CaseRecord[] }>('/api/cases'),
      ]);
      setEvidence(evRes.evidence);
      setSamplePresets(evRes.sample_presets || []);
      if (evRes.sample_presets && evRes.sample_presets.length > 0) {
        setSelectedSampleId((prev) => prev || evRes.sample_presets![0].id);
      }
      setCases(caseRes.cases);

      const currentId = selectedIdRef.current;
      if (currentId) {
        const refreshed = evRes.evidence.find((e) => e.id === currentId);
        if (refreshed) {
          setSelected(refreshed);
        } else if (evRes.evidence.length > 0) {
          selectEvidence(evRes.evidence[0]);
        }
      } else if (evRes.evidence.length > 0) {
        selectEvidence(evRes.evidence[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load evidence register.');
    } finally {
      setLoading(false);
    }
  }, [selectEvidence]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadEvidence();
    });
    return () => {
      active = false;
    };
  }, [loadEvidence]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Select a file to upload.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title);
      fd.append('description', description);
      if (caseId) fd.append('case_id', caseId);

      const res = await apiFetch<{ evidence: EvidenceRecord }>('/api/evidence', {
        method: 'POST',
        body: fd,
      });
      setTitle('');
      setDescription('');
      setFile(null);
      setSelected(res.evidence);
      selectedIdRef.current = res.evidence.id;
      setVerifyFeedback(
        `Ingested "${res.evidence.file_name}" · SHA-256: ${res.evidence.sha256_hash.slice(0, 20)}...`
      );
      await loadEvidence();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleImportSample() {
    if (!selectedSampleId) return;
    setImportingSample(true);
    setError('');
    try {
      const res = await apiFetch<{ evidence: EvidenceRecord }>('/api/evidence', {
        method: 'POST',
        body: JSON.stringify({
          sample_id: selectedSampleId,
          case_id: caseId || null,
        }),
      });
      setSelected(res.evidence);
      selectedIdRef.current = res.evidence.id;
      setVerifyFeedback(
        `Imported synthetic sample "${res.evidence.file_name}" · Extracted metadata & SHA-256 digest.`
      );
      await loadEvidence();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sample import failed.');
    } finally {
      setImportingSample(false);
    }
  }

  async function handleVerify(id: string) {
    setError('');
    setVerifyFeedback('');
    try {
      const res = await apiFetch<{
        integrity_status: string;
        actual_sha256: string;
        engine: string;
        disclaimer: string;
      }>(`/api/evidence/${id}/verify`, { method: 'POST' });
      setVerifyFeedback(
        `${res.engine}: ${res.integrity_status} (${res.actual_sha256.slice(0, 20)}...). ${res.disclaimer}`
      );
      await loadEvidence();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-base font-semibold text-slate-100">
          Evidence Laboratory
        </h2>
        <p className="text-xs text-slate-400">
          Import sample artifacts or upload files, compute SHA-256 digests, extract structured file
          metadata, and verify integrity
        </p>
      </div>

      <div className="rounded border border-amber-500/30 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200">
        <div className="flex items-center gap-2 font-semibold text-amber-300">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>Integrity Scope Notice</span>
        </div>
        <p className="mt-1 text-slate-300">
          SHA-256 verification confirms bit-level consistency against the recorded digest only. A
          cryptographic hash alone does not prove authenticity or establish legal chain of custody.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-300"
        >
          {error}
        </div>
      )}
      {verifyFeedback && (
        <div className="rounded border border-emerald-500/40 bg-emerald-950/25 p-3 text-xs text-emerald-200">
          {verifyFeedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Sample Import + Upload Form */}
        {canWrite && (
          <div className="xl:col-span-4 space-y-4">
            <section className="rounded border border-cyan-500/25 bg-[#0E1621] p-4">
              <h3 className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <FileCode2 className="h-3.5 w-3.5" />
                <span>Import Sample File</span>
              </h3>
              <p className="mt-1 text-[11px] text-slate-400">
                Load curated fictional artifacts directly into the lab with SHA-256 and metadata extraction.
              </p>
              <div className="mt-2.5 space-y-2.5">
                <select
                  aria-label="Select synthetic sample file"
                  value={selectedSampleId}
                  onChange={(e) => setSelectedSampleId(e.target.value)}
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                >
                  {samplePresets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.file_name} ({p.default_case_ref})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={importingSample || !selectedSampleId}
                  onClick={handleImportSample}
                  className="w-full rounded border border-cyan-400/50 bg-cyan-600/25 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/35 disabled:opacity-50"
                >
                  {importingSample ? 'Importing Sample...' : 'Import Sample File'}
                </button>
              </div>
            </section>

            <section className="rounded border border-cyan-500/25 bg-[#0E1621] p-4">
              <h3 className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <Upload className="h-3.5 w-3.5" />
                <span>Ingest Custom File</span>
              </h3>
              <p className="mt-1 text-[11px] text-slate-400">
                Allowed: .txt, .csv, .json, .log, .md, .pdf, .png, .jpg, .xml (max 5 MiB)
              </p>
              <form onSubmit={handleUpload} className="mt-3 space-y-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Artifact Title</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Port Gate Log Extract"
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Associated Case</label>
                  <select
                    value={caseId}
                    onChange={(e) => setCaseId(e.target.value)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                  >
                    <option value="">Unassigned / Default</option>
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.case_ref} · {c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Description</label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Select File</label>
                  <input
                    type="file"
                    aria-label="Evidence file"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-300 file:mr-3 file:rounded file:border-0 file:bg-cyan-600 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={uploading}
                  className="w-full rounded bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                >
                  {uploading ? 'Hashing & Uploading...' : 'Upload & Compute SHA-256'}
                </button>
              </form>
            </section>
          </div>
        )}

        {/* Right: Evidence Table + Metadata Inspector */}
        <div className={`${canWrite ? 'xl:col-span-8' : 'xl:col-span-12'} space-y-4`}>
          <div className="overflow-x-auto rounded border border-cyan-500/25 bg-[#0E1621]">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-400">Loading evidence...</div>
            ) : evidence.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No evidence records stored.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-cyan-500/20 bg-[#0B121C] text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">Title &amp; File</th>
                    <th className="px-3 py-2.5">Case</th>
                    <th className="px-3 py-2.5">SHA-256 Digest</th>
                    <th className="px-3 py-2.5">Integrity</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyan-500/10">
                  {evidence.map((ev) => (
                    <tr
                      key={ev.id}
                      className={`hover:bg-[#141F2E] ${
                        selected?.id === ev.id ? 'bg-cyan-950/30' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => selectEvidence(ev)}
                          className="text-left font-medium text-slate-100 hover:text-cyan-300"
                        >
                          {ev.title}
                        </button>
                        <div className="text-[11px] text-slate-400">
                          {ev.file_name} · v{ev.version} · {formatBytes(ev.file_size)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-cyan-300 whitespace-nowrap">
                        {ev.case_ref || 'Unlinked'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300">
                        {ev.sha256_hash.slice(0, 18)}...
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={
                            ev.integrity_status === 'Verified'
                              ? 'text-emerald-400 font-medium'
                              : 'text-rose-400 font-medium'
                          }
                        >
                          {ev.integrity_status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleVerify(ev.id)}
                          className="inline-flex items-center gap-1 rounded border border-cyan-500/30 px-2 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/10"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Verify Integrity</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Download ${ev.file_name}`}
                          onClick={() =>
                            apiDownloadBlob(`/api/evidence/${ev.id}/download`, ev.file_name)
                          }
                          className="inline-flex items-center rounded border border-slate-700 p-1 text-slate-300 hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {selected && (
            <section className="rounded border border-cyan-500/25 bg-[#0E1621] p-4 text-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-500/15 pb-2">
                <h3 className="font-semibold text-slate-100">{selected.title}</h3>
                <span className="font-mono text-[11px] text-slate-400">
                  Uploaded by {selected.uploaded_by || 'System'} · {selected.created_at.slice(0, 10)}
                </span>
              </div>
              <p className="text-slate-300">{selected.description}</p>
              <div className="rounded bg-[#080D14] p-2 font-mono text-[11px] text-cyan-300 break-all">
                SHA-256: {selected.sha256_hash}
              </div>

              {/* Extracted File Metadata */}
              {selected.metadata && (
                <div className="rounded border border-cyan-500/20 bg-[#080D14] p-3">
                  <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                    Extracted File Metadata
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 font-mono text-[11px]">
                    <div className="rounded bg-[#0E1621] p-2">
                      <div className="text-[10px] text-slate-500">Detected Format</div>
                      <div className="text-slate-100 truncate">{selected.metadata.detected_format}</div>
                    </div>
                    <div className="rounded bg-[#0E1621] p-2">
                      <div className="text-[10px] text-slate-500">Category / MIME</div>
                      <div className="text-slate-100 truncate">{selected.metadata.mime_category}</div>
                    </div>
                    <div className="rounded bg-[#0E1621] p-2">
                      <div className="text-[10px] text-slate-500">Size</div>
                      <div className="text-cyan-300">{formatBytes(selected.metadata.byte_size)}</div>
                    </div>
                    <div className="rounded bg-[#0E1621] p-2">
                      <div className="text-[10px] text-slate-500">Entropy</div>
                      <div className="text-emerald-400">{selected.metadata.entropy_bits} bits/B</div>
                    </div>
                    {selected.metadata.summary_fields
                      .filter((f) => f.label !== 'Entropy')
                      .map((f) => (
                        <div key={f.label} className="rounded bg-[#0E1621] p-2">
                          <div className="text-[10px] text-slate-500">{f.label}</div>
                          <div className="text-slate-200 truncate">{f.value}</div>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400">
                  Version History ({selected.versions?.length ?? 0})
                </div>
                <ul className="mt-1.5 space-y-1">
                  {(selected.versions || []).map((v) => (
                    <li
                      key={v.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#080D14] px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="font-mono text-cyan-300">
                        v{v.version} · {v.file_name}
                      </span>
                      <span className="text-slate-400">{v.note}</span>
                      <span className="font-mono text-slate-500">
                        {v.sha256_hash.slice(0, 16)}...
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
