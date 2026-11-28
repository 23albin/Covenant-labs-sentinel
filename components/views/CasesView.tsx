'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { CASE_PRIORITIES, CASE_STATUSES, hasRolePermission } from '@/lib/validation';
import type {
  CaseNote,
  CasePriority,
  CaseRecord,
  CaseStatus,
  EntityRecord,
  EvidenceRecord,
  NavSection,
  OperatorRole,
  TimelineEventRecord,
} from '@/types/sentinel';

interface CasesViewProps {
  operatorRole: OperatorRole;
  onNavigate: (section: NavSection) => void;
}

export default function CasesView({ operatorRole, onNavigate }: CasesViewProps) {
  const canWrite = hasRolePermission(operatorRole, 'write');
  const canDelete = hasRolePermission(operatorRole, 'delete');

  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Selected case detail state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<{
    case: CaseRecord;
    notes: CaseNote[];
    entities: EntityRecord[];
    evidence: EvidenceRecord[];
    timeline: TimelineEventRecord[];
  } | null>(null);
  const [noteInput, setNoteInput] = useState('');

  // Create Modal state
  const [showCreate, setShowCreate] = useState(false);
  const [formRef, setFormRef] = useState('NX-2026-010');
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formStatus, setFormStatus] = useState<CaseStatus>('Open');
  const [formPriority, setFormPriority] = useState<CasePriority>('Medium');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCases = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('q', search);
      if (statusFilter) qs.set('status', statusFilter);
      const casesRes = await apiFetch<{ cases: CaseRecord[] }>(`/api/cases?${qs.toString()}`);
      setCases(casesRes.cases);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cases.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadCases();
    });
    return () => {
      active = false;
    };
  }, [loadCases]);

  const loadDetail = useCallback(async (id: string) => {
    setSelectedId(id);
    setDetailLoading(true);
    try {
      const res = await apiFetch<{
        case: CaseRecord;
        notes: CaseNote[];
        entities: EntityRecord[];
        evidence: EvidenceRecord[];
        timeline: TimelineEventRecord[];
      }>(`/api/cases/${id}`);
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load case details.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  async function handleCreateCase(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ case: CaseRecord }>('/api/cases', {
        method: 'POST',
        body: JSON.stringify({
          case_ref: formRef,
          title: formTitle,
          description: formDesc,
          status: formStatus,
          priority: formPriority,
        }),
      });
      setShowCreate(false);
      setFormTitle('');
      setFormDesc('');
      await loadCases();
      await loadDetail(res.case.id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create case.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateCase(patch: Partial<CaseRecord>) {
    if (!detail) return;
    try {
      await apiFetch(`/api/cases/${detail.case.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadCases();
      await loadDetail(detail.case.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !noteInput.trim()) return;
    try {
      await apiFetch(`/api/cases/${detail.case.id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ content: noteInput }),
      });
      setNoteInput('');
      await loadDetail(detail.case.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add note.');
    }
  }

  async function handleDeleteCase(id: string) {
    try {
      await apiFetch(`/api/cases/${id}`, { method: 'DELETE' });
      if (selectedId === id) {
        setSelectedId(null);
        setDetail(null);
      }
      await loadCases();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">Case Management</h2>
          <p className="text-xs text-slate-400">
            Manage dossiers, priorities, assignments, investigation notes, and linked records
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Case</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded border border-cyan-500/20 bg-[#0E1621] p-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            aria-label="Search cases"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by case ref, title, or summary..."
            className="w-full rounded border border-cyan-500/20 bg-[#080D14] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 rounded border border-cyan-500/20 bg-[#080D14] p-1">
          {['', ...CASE_STATUSES].map((st) => (
            <button
              key={st || 'all'}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded px-2.5 py-1 text-xs whitespace-nowrap transition-colors ${
                statusFilter === st
                  ? 'bg-cyan-500/20 text-cyan-300 font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {st || 'All'}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Cases Table */}
        <div className="xl:col-span-7 overflow-x-auto rounded border border-cyan-500/25 bg-[#0E1621]">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Loading cases...</div>
          ) : cases.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-300">No matching cases found.</p>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="mt-3 rounded bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white"
                >
                  Create First Case
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-cyan-500/20 bg-[#0B121C] text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">Reference</th>
                  <th className="px-3 py-2.5">Title</th>
                  <th className="px-3 py-2.5">Priority</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Records</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10">
                {cases.map((c) => {
                  const isSelected = selectedId === c.id;
                  const prioColor =
                    c.priority === 'Critical'
                      ? 'text-rose-400'
                      : c.priority === 'High'
                      ? 'text-amber-400'
                      : 'text-slate-300';
                  return (
                    <tr
                      key={c.id}
                      className={`transition-colors hover:bg-[#141F2E] ${
                        isSelected ? 'bg-cyan-950/30' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5 font-mono text-cyan-300 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => loadDetail(c.id)}
                          className="hover:underline"
                        >
                          {c.case_ref}
                        </button>
                      </td>
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => loadDetail(c.id)}
                          className="text-left font-medium text-slate-100 hover:text-cyan-300"
                        >
                          {c.title}
                        </button>
                        <div className="text-[11px] text-slate-500">
                          Created {c.created_at.slice(0, 10)}
                        </div>
                      </td>
                      <td className={`px-3 py-2.5 font-medium ${prioColor}`}>{c.priority}</td>
                      <td className="px-3 py-2.5 text-slate-300">{c.status}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-400 whitespace-nowrap">
                        {c.entity_count ?? 0} ent · {c.evidence_count ?? 0} ev
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Case Detail Panel */}
        <div className="xl:col-span-5 rounded border border-cyan-500/25 bg-[#0E1621] p-4">
          {detailLoading ? (
            <div className="py-10 text-center text-xs text-slate-400">Loading dossier...</div>
          ) : !detail ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Select a case reference from the table to inspect notes, linked entities, evidence,
              and timeline events.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-cyan-500/15 pb-3">
                <div>
                  <div className="font-mono text-xs text-cyan-300">{detail.case.case_ref}</div>
                  <h3 className="mt-0.5 font-display text-sm font-semibold text-slate-100">
                    {detail.case.title}
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate('reports')}
                    className="inline-flex items-center gap-1 rounded border border-cyan-500/30 px-2.5 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/10"
                  >
                    <FileText className="h-3 w-3" />
                    <span>Report</span>
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      aria-label={`Delete case ${detail.case.case_ref}`}
                      onClick={() => handleDeleteCase(detail.case.id)}
                      className="rounded border border-rose-500/30 p-1.5 text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-300">{detail.case.description}</p>

              {canWrite && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">Status</label>
                    <select
                      aria-label="Case status"
                      value={detail.case.status}
                      onChange={(e) => handleUpdateCase({ status: e.target.value as CaseStatus })}
                      className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2 py-1 text-xs text-slate-200"
                    >
                      {CASE_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">Priority</label>
                    <select
                      aria-label="Case priority"
                      value={detail.case.priority}
                      onChange={(e) =>
                        handleUpdateCase({ priority: e.target.value as CasePriority })
                      }
                      className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2 py-1 text-xs text-slate-200"
                    >
                      {CASE_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 border-y border-cyan-500/15 py-2.5 text-center text-xs">
                <div>
                  <div className="font-mono text-sm font-semibold text-cyan-300">
                    {detail.entities.length}
                  </div>
                  <div className="text-[11px] text-slate-400">Entities</div>
                </div>
                <div>
                  <div className="font-mono text-sm font-semibold text-emerald-400">
                    {detail.evidence.length}
                  </div>
                  <div className="text-[11px] text-slate-400">Evidence</div>
                </div>
                <div>
                  <div className="font-mono text-sm font-semibold text-amber-300">
                    {detail.timeline.length}
                  </div>
                  <div className="text-[11px] text-slate-400">Timeline</div>
                </div>
              </div>

              {/* Investigation Notes */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Investigation Notes ({detail.notes.length})
                </h4>
                {canWrite && (
                  <form onSubmit={handleAddNote} className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Add analytical observation note..."
                      className="flex-1 rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 whitespace-nowrap"
                    >
                      Add Note
                    </button>
                  </form>
                )}
                <div className="mt-2.5 max-h-48 space-y-2 overflow-y-auto">
                  {detail.notes.length === 0 ? (
                    <p className="text-xs text-slate-500">No investigation notes recorded.</p>
                  ) : (
                    detail.notes.map((n) => (
                      <div
                        key={n.id}
                        className="rounded border border-cyan-500/15 bg-[#080D14] p-2.5 text-xs"
                      >
                        <div className="flex justify-between text-[11px] text-slate-400">
                          <span className="font-medium text-cyan-300">{n.author_name}</span>
                          <span className="font-mono">{n.created_at.slice(0, 16)}</span>
                        </div>
                        <p className="mt-1 text-slate-200">{n.content}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Create Case Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-label="Create new case"
            className="w-full max-w-lg rounded border border-cyan-500/30 bg-[#0E1621] p-5"
          >
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Create Investigation Case
            </h3>
            {formError && (
              <div className="mt-3 rounded border border-rose-500/40 bg-rose-950/30 p-2.5 text-xs text-rose-300">
                {formError}
              </div>
            )}
            <form onSubmit={handleCreateCase} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="case-ref" className="mb-1 block text-xs text-slate-300">
                    Case Reference
                  </label>
                  <input
                    id="case-ref"
                    type="text"
                    required
                    value={formRef}
                    onChange={(e) => setFormRef(e.target.value)}
                    placeholder="NX-2026-010"
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 font-mono text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="case-prio" className="mb-1 block text-xs text-slate-300">
                    Priority
                  </label>
                  <select
                    id="case-prio"
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as CasePriority)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                  >
                    {CASE_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="case-title" className="mb-1 block text-xs text-slate-300">
                  Case Title
                </label>
                <input
                  id="case-title"
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Operation Harbor Glass (Fictional)"
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="case-desc" className="mb-1 block text-xs text-slate-300">
                  Analytical Scope &amp; Description
                </label>
                <textarea
                  id="case-desc"
                  required
                  rows={3}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Describe fictional scenario objectives and authorised datasets..."
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="case-status" className="mb-1 block text-xs text-slate-300">
                  Initial Status
                </label>
                <select
                  id="case-status"
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as CaseStatus)}
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                >
                  {CASE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
                >
                  {submitting ? 'Saving...' : 'Create Case'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
