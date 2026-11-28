'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowDownUp, CheckCircle2, Clock, Plus, Trash2 } from 'lucide-react';
import { sortTimelineChronologically } from '@/lib/analytics';
import { apiFetch } from '@/lib/api-client';
import type { TimelineAuditSummary } from '@/lib/timeline-audit';
import { hasRolePermission } from '@/lib/validation';
import type {
  CaseRecord,
  EntityRecord,
  EvidenceRecord,
  OperatorRole,
  TimelineEventRecord,
} from '@/types/sentinel';

interface TimelineViewProps {
  operatorRole: OperatorRole;
}

export default function TimelineView({ operatorRole }: TimelineViewProps) {
  const canWrite = hasRolePermission(operatorRole, 'write');
  const canDelete = hasRolePermission(operatorRole, 'delete');

  const [events, setEvents] = useState<TimelineEventRecord[]>([]);
  const [ascending, setAscending] = useState(true);
  const [cppMetrics, setCppMetrics] = useState<{
    engine: string;
    event_count: number;
    total_span_sec: number;
    mean_interval_sec: number;
    max_gap_sec: number;
    burst_clusters: number;
  } | null>(null);
  const [audit, setAudit] = useState<TimelineAuditSummary | null>(null);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [entities, setEntities] = useState<EntityRecord[]>([]);
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);

  const [caseFilter, setCaseFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [error, setError] = useState('');

  // Add event form
  const [title, setTitle] = useState('');
  const [timestamp, setTimestamp] = useState('2026-11-27T10:00');
  const [description, setDescription] = useState('');
  const [eventCaseId, setEventCaseId] = useState('');
  const [entityId, setEntityId] = useState('');
  const [evidenceId, setEvidenceId] = useState('');

  const loadTimeline = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams();
      if (caseFilter) qs.set('case_id', caseFilter);
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);

      const [tlRes, caseRes, entRes, evRes] = await Promise.all([
        apiFetch<{
          events: TimelineEventRecord[];
          cpp_metrics: typeof cppMetrics;
          timestamp_audit: TimelineAuditSummary;
        }>(`/api/timeline?${qs.toString()}`),
        apiFetch<{ cases: CaseRecord[] }>('/api/cases'),
        apiFetch<{ entities: EntityRecord[] }>('/api/entities'),
        apiFetch<{ evidence: EvidenceRecord[] }>('/api/evidence'),
      ]);
      setEvents(tlRes.events);
      setCppMetrics(tlRes.cpp_metrics);
      setAudit(tlRes.timestamp_audit);
      setCases(caseRes.cases);
      setEntities(entRes.entities);
      setEvidence(evRes.evidence);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load timeline.');
    }
  }, [caseFilter, fromDate, toDate]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadTimeline();
    });
    return () => {
      active = false;
    };
  }, [loadTimeline]);

  async function handleAddEvent(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/timeline', {
        method: 'POST',
        body: JSON.stringify({
          case_id: eventCaseId || caseFilter || null,
          event_timestamp: new Date(timestamp).toISOString(),
          title,
          description,
          entity_id: entityId || null,
          evidence_id: evidenceId || null,
        }),
      });
      setTitle('');
      setDescription('');
      await loadTimeline();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record timeline event.');
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/api/timeline/${id}`, { method: 'DELETE' });
      await loadTimeline();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  const orderedEvents = sortTimelineChronologically(events, ascending);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-base font-semibold text-slate-100">
          Timeline Reconstruction
        </h2>
        <p className="text-xs text-slate-400">
          Arrange events &amp; evidence chronologically, compare recorded timestamps, and identify
          temporal inconsistencies
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3 rounded border border-cyan-500/20 bg-[#0E1621] p-3 text-xs">
        <div>
          <label className="mb-1 block text-[11px] text-slate-400">Filter by Case</label>
          <select
            value={caseFilter}
            onChange={(e) => setCaseFilter(e.target.value)}
            className="rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="">All Cases</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.case_ref}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-slate-400">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 font-mono text-xs text-slate-200"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-slate-400">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 font-mono text-xs text-slate-200"
          />
        </div>
        <button
          type="button"
          onClick={() => setAscending((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded border border-cyan-500/25 bg-[#080D14] px-2.5 py-1.5 font-mono text-xs text-cyan-300 hover:bg-cyan-500/10"
        >
          <ArrowDownUp className="h-3.5 w-3.5" />
          <span>{ascending ? 'Oldest First' : 'Newest First'}</span>
        </button>
        {cppMetrics && (
          <div className="ml-auto flex flex-wrap gap-4 rounded border border-cyan-500/20 bg-[#080D14] px-3 py-1.5 font-mono text-[11px]">
            <span className="text-cyan-300">
              Events: <strong>{cppMetrics.event_count}</strong>
            </span>
            <span className="text-slate-300">
              Burst Clusters (C++20): <strong>{cppMetrics.burst_clusters}</strong>
            </span>
            <span className="text-slate-400">
              Max Gap: <strong>{Math.round(cppMetrics.max_gap_sec / 3600)}h</strong>
            </span>
          </div>
        )}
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
          <section className="xl:col-span-4 rounded border border-cyan-500/25 bg-[#0E1621] p-4">
            <h3 className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-cyan-300">
              <Plus className="h-3.5 w-3.5" />
              <span>Add Chronological Event</span>
            </h3>
            <form onSubmit={handleAddEvent} className="mt-3 space-y-2.5">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Timestamp (UTC/Local)</label>
                <input
                  type="datetime-local"
                  required
                  value={timestamp}
                  onChange={(e) => setTimestamp(e.target.value)}
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Event Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Port Gate Anomaly Detected"
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Case</label>
                <select
                  value={eventCaseId}
                  onChange={(e) => setEventCaseId(e.target.value)}
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                >
                  <option value="">General</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.case_ref}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Entity</label>
                  <select
                    value={entityId}
                    onChange={(e) => setEntityId(e.target.value)}
                    className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2 py-1.5 text-xs text-slate-100"
                  >
                    <option value="">None</option>
                    {entities.map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        {ent.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Evidence</label>
                  <select
                    value={evidenceId}
                    onChange={(e) => setEvidenceId(e.target.value)}
                    className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2 py-1.5 text-xs text-slate-100"
                  >
                    <option value="">None</option>
                    {evidence.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Description</label>
                <textarea
                  rows={2}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
              >
                Record Timeline Event
              </button>
            </form>
          </section>
        )}

        <div className={`${canWrite ? 'xl:col-span-8' : 'xl:col-span-12'} space-y-4`}>
          {/* Timestamp Comparison & Inconsistency Detector */}
          {audit && (
            <section className="rounded border border-cyan-500/25 bg-[#0E1621] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-500/15 pb-2">
                <h3 className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                  <span>Timestamp Comparison &amp; Inconsistency Audit</span>
                </h3>
                <div className="flex items-center gap-3 font-mono text-[11px]">
                  <span className="text-emerald-400">Consistent: {audit.consistent_count}</span>
                  <span className={audit.flagged_count > 0 ? 'text-amber-400' : 'text-slate-400'}>
                    Flagged: {audit.flagged_count}
                  </span>
                </div>
              </div>

              {audit.inconsistencies.length > 0 && (
                <ul className="space-y-1.5">
                  {audit.inconsistencies.map((inc, idx) => (
                    <li
                      key={`${inc.event_id}-${inc.code}-${idx}`}
                      className="rounded border border-amber-500/30 bg-amber-950/20 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="font-mono font-semibold text-amber-300">[{inc.code}]</span>{' '}
                      <span className="font-medium text-slate-100">{inc.event_title}:</span>{' '}
                      <span className="text-slate-300">{inc.detail}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="border-b border-cyan-500/15 bg-[#080D14] text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="px-2.5 py-1.5">Event</th>
                      <th className="px-2.5 py-1.5">Recorded Time</th>
                      <th className="px-2.5 py-1.5">Case Created</th>
                      <th className="px-2.5 py-1.5">Evidence Logged</th>
                      <th className="px-2.5 py-1.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cyan-500/10">
                    {audit.comparisons.map((row) => (
                      <tr key={row.event_id}>
                        <td className="px-2.5 py-1.5 font-sans font-medium text-slate-200">
                          {row.event_title}
                        </td>
                        <td className="px-2.5 py-1.5 text-cyan-300">
                          {row.event_timestamp.replace('T', ' ').slice(0, 16)}Z
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-400">
                          {row.case_created_at
                            ? `${row.case_created_at.replace('T', ' ').slice(0, 16)}Z`
                            : 'N/A'}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-400">
                          {row.evidence_created_at
                            ? `${row.evidence_created_at.replace('T', ' ').slice(0, 16)}Z`
                            : 'N/A'}
                        </td>
                        <td className="px-2.5 py-1.5">
                          {row.status === 'Consistent' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              Consistent
                            </span>
                          ) : (
                            <span className="text-amber-400">{row.flags.join(', ')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Chronological Event Cards */}
          <div className="space-y-3">
            {orderedEvents.length === 0 ? (
              <div className="rounded border border-cyan-500/20 bg-[#0E1621] p-8 text-center text-xs text-slate-400">
                No chronological events match the current filter.
              </div>
            ) : (
              orderedEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded border border-cyan-500/25 bg-[#0E1621] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 text-cyan-400" />
                      <span className="font-mono text-cyan-300">
                        {ev.event_timestamp.replace('T', ' ').slice(0, 19)}Z
                      </span>
                      {ev.case_ref && (
                        <span className="font-mono text-slate-400">· {ev.case_ref}</span>
                      )}
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        aria-label={`Delete event ${ev.title}`}
                        onClick={() => handleDelete(ev.id)}
                        className="text-rose-400 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <h4 className="mt-1.5 font-display text-sm font-semibold text-slate-100">
                    {ev.title}
                  </h4>
                  <p className="mt-1 text-slate-300">{ev.description}</p>
                  {(ev.entity_name || ev.evidence_title) && (
                    <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-400">
                      {ev.entity_name && <span>Entity: {ev.entity_name}</span>}
                      {ev.evidence_title && <span>Evidence: {ev.evidence_title}</span>}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
