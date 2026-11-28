'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { hasRolePermission } from '@/lib/validation';
import type { AuditLogRecord, OperatorRole } from '@/types/sentinel';

interface AuditLogsViewProps {
  operatorRole: OperatorRole;
}

export default function AuditLogsView({ operatorRole }: AuditLogsViewProps) {
  const canAudit = hasRolePermission(operatorRole, 'audit');
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [resourceFilter, setResourceFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLogs = useCallback(async () => {
    if (!canAudit) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const qs = resourceFilter ? `?resource=${encodeURIComponent(resourceFilter)}` : '';
      const res = await apiFetch<{ logs: AuditLogRecord[] }>(`/api/audit-logs${qs}`);
      setLogs(res.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [canAudit, resourceFilter]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadLogs();
    });
    return () => {
      active = false;
    };
  }, [loadLogs]);

  if (!canAudit) {
    return (
      <div className="rounded border border-amber-500/30 bg-amber-950/20 p-4 text-xs text-amber-200">
        Access Restricted: Audit Logs require Senior Analyst or Administrator clearance.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">Activity Logs</h2>
          <p className="text-xs text-slate-400">
            Session-recorded analytical, graph, geospatial, and evidence verification events
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter audit logs by resource"
            value={resourceFilter}
            onChange={(e) => setResourceFilter(e.target.value)}
            className="rounded border border-cyan-500/25 bg-[#0E1621] px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="">All Resources</option>
            <option value="SYSTEM">SYSTEM</option>
            <option value="CASE">CASE</option>
            <option value="PERSONNEL">PERSONNEL</option>
            <option value="ENTITY">ENTITY</option>
            <option value="RELATIONSHIP">RELATIONSHIP</option>
            <option value="GRAPH">GRAPH</option>
            <option value="GEO_MARKER">GEO_MARKER</option>
            <option value="GEO_ROUTE">GEO_ROUTE</option>
            <option value="EVIDENCE">EVIDENCE</option>
            <option value="TIMELINE">TIMELINE</option>
            <option value="REPORT">REPORT</option>
            <option value="DOWNLOAD">DOWNLOAD</option>
            <option value="SETTINGS">SETTINGS</option>
          </select>
          <button
            type="button"
            onClick={loadLogs}
            className="inline-flex items-center gap-1.5 rounded border border-cyan-500/30 bg-[#0E1621] px-3 py-1.5 text-xs text-cyan-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded border border-cyan-500/25 bg-[#0E1621]">
        {loading ? (
          <div className="p-6 text-center text-xs text-slate-400">Loading audit events...</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-cyan-500/20 bg-[#0B121C] text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Timestamp (UTC)</th>
                <th className="px-3 py-2.5">Action</th>
                <th className="px-3 py-2.5">Operator</th>
                <th className="px-3 py-2.5">Resource</th>
                <th className="px-3 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-500/10">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-[#141F2E]">
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                    {log.created_at.replace('T', ' ').slice(0, 19)}Z
                  </td>
                  <td className="px-3 py-2 font-mono font-medium text-cyan-300 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="px-3 py-2">
                    <span className="text-slate-200">{log.operator_email}</span>{' '}
                    <span className="text-[11px] text-slate-500">({log.operator_role})</span>
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-300">{log.resource_type}</td>
                  <td className="px-3 py-2 text-slate-300">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
