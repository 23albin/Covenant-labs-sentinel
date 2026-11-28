'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileDown, FilePlus2, Paperclip } from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '@/lib/api-client';
import { hasRolePermission } from '@/lib/validation';
import type {
  CaseRecord,
  EvidenceRecord,
  IntelligenceReportRecord,
  OperatorRole,
} from '@/types/sentinel';

interface ReportsViewProps {
  operatorRole: OperatorRole;
}

export default function ReportsView({ operatorRole }: ReportsViewProps) {
  const canWrite = hasRolePermission(operatorRole, 'write');

  const [reports, setReports] = useState<IntelligenceReportRecord[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [evidenceList, setEvidenceList] = useState<EvidenceRecord[]>([]);
  const [selected, setSelected] = useState<IntelligenceReportRecord | null>(null);
  const [error, setError] = useState('');

  const [caseId, setCaseId] = useState('');
  const [title, setTitle] = useState('');
  const [observations, setObservations] = useState('');
  const [sources, setSources] = useState('');
  const [attachedEvidenceIds, setAttachedEvidenceIds] = useState<string[]>([]);
  const [limitations, setLimitations] = useState(
    'Fictional training dataset only. Approximate coordinates (±5 km). SHA-256 verification confirms bit-level file consistency only and does not independently establish chain of custody.'
  );
  const [submitting, setSubmitting] = useState(false);

  const selectedIdRef = useRef<string | null>(null);
  const selectReport = useCallback((rep: IntelligenceReportRecord | null) => {
    selectedIdRef.current = rep?.id ?? null;
    setSelected(rep);
  }, []);

  const loadReports = useCallback(async () => {
    setError('');
    try {
      const [repRes, caseRes, evRes] = await Promise.all([
        apiFetch<{ reports: IntelligenceReportRecord[] }>('/api/reports'),
        apiFetch<{ cases: CaseRecord[] }>('/api/cases'),
        apiFetch<{ evidence: EvidenceRecord[] }>('/api/evidence'),
      ]);
      setReports(repRes.reports);
      setCases(caseRes.cases);
      setEvidenceList(evRes.evidence);
      if (caseRes.cases.length > 0) {
        setCaseId((prev) => prev || caseRes.cases[0].id);
      }
      const curId = selectedIdRef.current;
      if (curId) {
        const refreshed = repRes.reports.find((r) => r.id === curId);
        if (refreshed) {
          setSelected(refreshed);
        } else if (repRes.reports.length > 0) {
          selectReport(repRes.reports[0]);
        }
      } else if (repRes.reports.length > 0) {
        selectReport(repRes.reports[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load intelligence reports.');
    }
  }, [selectReport]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadReports();
    });
    return () => {
      active = false;
    };
  }, [loadReports]);

  function toggleEvidenceAttachment(evId: string) {
    setAttachedEvidenceIds((prev) =>
      prev.includes(evId) ? prev.filter((id) => id !== evId) : [...prev, evId]
    );
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const attachedNames = evidenceList
        .filter((ev) => attachedEvidenceIds.includes(ev.id))
        .map((ev) => `${ev.title} (SHA-256: ${ev.sha256_hash.slice(0, 12)}...)`);
      const combinedSources =
        attachedNames.length > 0
          ? `${sources.trim()}${sources.trim() ? '; ' : ''}Attached Evidence: ${attachedNames.join('; ')}`
          : sources;

      const res = await apiFetch<{ report: IntelligenceReportRecord }>('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          case_id: caseId,
          title,
          analyst_observations: observations,
          source_references: combinedSources,
          uncertainty_limitations: limitations,
          attached_evidence_ids: attachedEvidenceIds,
        }),
      });
      setTitle('');
      setObservations('');
      setSources('');
      setAttachedEvidenceIds([]);
      selectReport(res.report);
      await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate report.');
    } finally {
      setSubmitting(false);
    }
  }

  const evidenceLookup = new Map(evidenceList.map((ev) => [ev.id, ev]));

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-base font-semibold text-slate-100">
          Intelligence Reports (Covenant-Cyber)
        </h2>
        <p className="text-xs text-slate-400">
          Structured intelligence assessments with downloadable PDF dossiers, selectable evidence
          attachments, findings, and documented uncertainty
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

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {canWrite && (
          <section className="xl:col-span-5 rounded border border-cyan-500/25 bg-[#0E1621] p-4">
            <h3 className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-cyan-300">
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>Compile Intelligence Report</span>
            </h3>
            <form onSubmit={handleGenerate} className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Target Case</label>
                <select
                  value={caseId}
                  onChange={(e) => setCaseId(e.target.value)}
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                >
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.case_ref} · {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Report Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Sector Assessment & Graph Summary"
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Findings &amp; Analyst Observations
                </label>
                <textarea
                  rows={3}
                  required
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="Synthesize findings across entities, relationships, and timeline..."
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                />
              </div>

              {/* Selectable Evidence Reference Attachments */}
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs text-slate-300">
                  <Paperclip className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Attach Evidence References ({attachedEvidenceIds.length} selected)</span>
                </label>
                <div className="max-h-32 overflow-y-auto space-y-1 rounded border border-cyan-500/20 bg-[#080D14] p-2">
                  {evidenceList.length === 0 ? (
                    <div className="font-mono text-[11px] text-slate-500">
                      No evidence files available.
                    </div>
                  ) : (
                    evidenceList.map((ev) => {
                      const checked = attachedEvidenceIds.includes(ev.id);
                      return (
                        <label
                          key={ev.id}
                          className="flex items-start gap-2 rounded px-1.5 py-1 text-[11px] text-slate-200 hover:bg-cyan-500/10 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleEvidenceAttachment(ev.id)}
                            className="mt-0.5 accent-cyan-500"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium">{ev.title}</div>
                            <div className="truncate font-mono text-[10px] text-slate-400">
                              {ev.case_ref || 'Unassigned'} · {ev.sha256_hash.slice(0, 14)}...
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-300">Source References</label>
                <textarea
                  rows={2}
                  required
                  value={sources}
                  onChange={(e) => setSources(e.target.value)}
                  placeholder="Fictional personnel IDs, manifest logs, sector coordinates..."
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Uncertainty &amp; Limitations
                </label>
                <textarea
                  rows={2}
                  required
                  value={limitations}
                  onChange={(e) => setLimitations(e.target.value)}
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
              >
                {submitting ? 'Generating Report...' : 'Generate Intelligence Report'}
              </button>
            </form>
          </section>
        )}

        <div className={`${canWrite ? 'xl:col-span-7' : 'xl:col-span-12'} space-y-4`}>
          <div className="overflow-x-auto rounded border border-cyan-500/25 bg-[#0E1621]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-cyan-500/20 bg-[#0B121C] text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">Report Ref</th>
                  <th className="px-3 py-2.5">Case</th>
                  <th className="px-3 py-2.5">Title</th>
                  <th className="px-3 py-2.5 text-right">PDF Export</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {reports.map((rep) => (
                  <tr
                    key={rep.id}
                    className={`hover:bg-[#141F2E] ${
                      selected?.id === rep.id ? 'bg-cyan-950/30' : ''
                    }`}
                  >
                    <td className="px-3 py-2.5 font-mono text-cyan-300">
                      <button
                        type="button"
                        onClick={() => selectReport(rep)}
                        className="hover:underline"
                      >
                        {rep.report_ref}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-300">{rep.case_ref}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-100">{rep.title}</td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          apiDownloadBlob(`/api/reports/${rep.id}/pdf`, `${rep.report_ref}.pdf`)
                        }
                        className="inline-flex items-center gap-1 rounded border border-cyan-500/30 px-2.5 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/10"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        <span>Download PDF</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selected && (
            <section className="rounded border border-cyan-500/25 bg-[#0E1621] p-4 text-xs space-y-3">
              <div className="flex items-center justify-between border-b border-cyan-500/15 pb-2">
                <div>
                  <span className="font-mono text-cyan-300">{selected.report_ref}</span> ·{' '}
                  <span className="font-mono text-slate-400">{selected.case_ref}</span>
                  <h3 className="mt-0.5 font-display text-sm font-semibold text-slate-100">
                    {selected.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    apiDownloadBlob(`/api/reports/${selected.id}/pdf`, `${selected.report_ref}.pdf`)
                  }
                  className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>Export PDF</span>
                </button>
              </div>
              <div>
                <div className="text-[11px] uppercase text-slate-400">
                  Findings &amp; Analyst Observations
                </div>
                <p className="mt-1 text-slate-200">{selected.analyst_observations}</p>
              </div>
              {selected.attached_evidence_ids && selected.attached_evidence_ids.length > 0 && (
                <div>
                  <div className="text-[11px] uppercase text-cyan-300">
                    Explicitly Attached Evidence ({selected.attached_evidence_ids.length})
                  </div>
                  <ul className="mt-1 space-y-1">
                    {selected.attached_evidence_ids.map((id) => {
                      const ev = evidenceLookup.get(id);
                      return (
                        <li
                          key={id}
                          className="flex items-center justify-between rounded bg-[#080D14] px-2.5 py-1 font-mono text-[11px]"
                        >
                          <span className="text-slate-200">{ev ? ev.title : id}</span>
                          {ev && (
                            <span className="text-emerald-400">{ev.sha256_hash.slice(0, 16)}...</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              <div>
                <div className="text-[11px] uppercase text-slate-400">Source References</div>
                <p className="mt-1 text-slate-300">{selected.source_references}</p>
              </div>
              <div>
                <div className="text-[11px] uppercase text-amber-300">
                  Uncertainty &amp; Limitations
                </div>
                <p className="mt-1 text-slate-300">{selected.uncertainty_limitations}</p>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
