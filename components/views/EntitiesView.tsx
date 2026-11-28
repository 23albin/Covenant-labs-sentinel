'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Network, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { ENTITY_TYPES, hasRolePermission } from '@/lib/validation';
import type {
  CaseRecord,
  EntityRecord,
  EntityType,
  NavSection,
  OperatorRole,
  PersonnelRecord,
} from '@/types/sentinel';

interface EntitiesViewProps {
  operatorRole: OperatorRole;
  onNavigate: (section: NavSection) => void;
}

export default function EntitiesView({ operatorRole, onNavigate }: EntitiesViewProps) {
  const canWrite = hasRolePermission(operatorRole, 'write');
  const canDelete = hasRolePermission(operatorRole, 'delete');

  const [entities, setEntities] = useState<EntityRecord[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [personnel, setPersonnel] = useState<PersonnelRecord[]>([]);
  const [typeFilter, setTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [entityType, setEntityType] = useState<EntityType>('Organisation');
  const [caseId, setCaseId] = useState('');
  const [personnelId, setPersonnelId] = useState('');
  const [riskTier, setRiskTier] = useState<'Routine' | 'Elevated' | 'Priority'>('Routine');
  const [summary, setSummary] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = typeFilter ? `?type=${encodeURIComponent(typeFilter)}` : '';
      const [entRes, caseRes, perRes] = await Promise.all([
        apiFetch<{ entities: EntityRecord[] }>(`/api/entities${qs}`),
        apiFetch<{ cases: CaseRecord[] }>('/api/cases'),
        apiFetch<{ personnel: PersonnelRecord[] }>('/api/personnel'),
      ]);
      setEntities(entRes.entities);
      setCases(caseRes.cases);
      setPersonnel(perRes.personnel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load entities.');
    } finally {
      setLoading(false);
    }
  }, [typeFilter]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/entities', {
        method: 'POST',
        body: JSON.stringify({
          name,
          entity_type: entityType,
          case_id: caseId || null,
          personnel_id: personnelId || null,
          risk_tier: riskTier,
          summary,
        }),
      });
      setShowCreate(false);
      setName('');
      setSummary('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create entity.');
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/api/entities/${id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Entity Intelligence
          </h2>
          <p className="text-xs text-slate-400">
            Registry of fictional people, organisations, cases, locations, events, and evidence nodes
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('relationships')}
            className="inline-flex items-center gap-1.5 rounded border border-cyan-500/30 bg-[#0E1621] px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/10 whitespace-nowrap"
          >
            <Network className="h-3.5 w-3.5" />
            <span>Open Graph Engine</span>
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Register Entity</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1 rounded border border-cyan-500/20 bg-[#0E1621] p-1.5">
        {['', ...ENTITY_TYPES].map((t) => (
          <button
            key={t || 'all'}
            type="button"
            onClick={() => setTypeFilter(t)}
            className={`rounded px-3 py-1.5 text-xs whitespace-nowrap transition-colors ${
              typeFilter === t
                ? 'bg-cyan-500/20 text-cyan-300 font-medium'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t || 'All Types'}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded border border-cyan-500/25 bg-[#0E1621]">
        {loading ? (
          <div className="p-6 text-center text-xs text-slate-400">Loading entity registry...</div>
        ) : entities.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">No entities registered.</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-cyan-500/20 bg-[#0B121C] text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Entity Name</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5">Case Ref</th>
                <th className="px-3 py-2.5">Tier</th>
                <th className="px-3 py-2.5">Summary</th>
                {canDelete && <th className="px-3 py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-500/10">
              {entities.map((ent) => (
                <tr key={ent.id} className="hover:bg-[#141F2E]">
                  <td className="px-3 py-2.5 font-medium text-slate-100">{ent.name}</td>
                  <td className="px-3 py-2.5 text-cyan-300">{ent.entity_type}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-400">
                    {ent.case_ref || 'Cross-Case'}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={
                        ent.risk_tier === 'Priority'
                          ? 'text-rose-400'
                          : ent.risk_tier === 'Elevated'
                          ? 'text-amber-400'
                          : 'text-slate-300'
                      }
                    >
                      {ent.risk_tier}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-300 max-w-md">{ent.summary}</td>
                  {canDelete && (
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        aria-label={`Delete entity ${ent.name}`}
                        onClick={() => handleDelete(ent.id)}
                        className="rounded p-1 text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-label="Register intelligence entity"
            className="w-full max-w-lg rounded border border-cyan-500/30 bg-[#0E1621] p-5"
          >
            <h3 className="font-display text-sm font-semibold text-slate-100">Register Entity</h3>
            <form onSubmit={handleCreate} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Entity Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Entity Type</label>
                  <select
                    value={entityType}
                    onChange={(e) => setEntityType(e.target.value as EntityType)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                  >
                    {ENTITY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Analytical Tier</label>
                  <select
                    value={riskTier}
                    onChange={(e) =>
                      setRiskTier(e.target.value as 'Routine' | 'Elevated' | 'Priority')
                    }
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                  >
                    <option value="Routine">Routine</option>
                    <option value="Elevated">Elevated</option>
                    <option value="Priority">Priority</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Linked Case</label>
                  <select
                    value={caseId}
                    onChange={(e) => setCaseId(e.target.value)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                  >
                    <option value="">Cross-Case</option>
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.case_ref}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Fictional Personnel Link</label>
                  <select
                    value={personnelId}
                    onChange={(e) => setPersonnelId(e.target.value)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                  >
                    <option value="">None</option>
                    {personnel.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.assigned_id} · {p.full_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Summary</label>
                <textarea
                  rows={2}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
                >
                  Register Entity
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
