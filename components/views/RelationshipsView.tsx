'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GitMerge, Cpu, Download, Maximize2, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { findSharedConnections, type SharedConnectionResult } from '@/lib/analytics';
import { hasRolePermission } from '@/lib/validation';
import type {
  CaseRecord,
  EntityRecord,
  GraphAnalysisPayload,
  OperatorRole,
  RelationshipRecord,
} from '@/types/sentinel';

interface RelationshipsViewProps {
  operatorRole: OperatorRole;
}

const TYPE_NODE_COLORS: Record<string, string> = {
  Person: '#06b6d4',
  Organisation: '#3b82f6',
  Case: '#f59e0b',
  Location: '#10b981',
  Event: '#a855f7',
  Evidence: '#ef4444',
};

export default function RelationshipsView({ operatorRole }: RelationshipsViewProps) {
  const canWrite = hasRolePermission(operatorRole, 'write');
  const canDelete = hasRolePermission(operatorRole, 'delete');

  const cyContainerRef = useRef<HTMLDivElement | null>(null);
  const cyInstanceRef = useRef<import('cytoscape').Core | null>(null);

  const [entities, setEntities] = useState<EntityRecord[]>([]);
  const [relationships, setRelationships] = useState<RelationshipRecord[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [caseFilter, setCaseFilter] = useState('');
  const [selectedEntity, setSelectedEntity] = useState<EntityRecord | null>(null);

  const [analysis, setAnalysis] = useState<GraphAnalysisPayload | null>(null);
  const [pathStart, setPathStart] = useState('');
  const [pathEnd, setPathEnd] = useState('');
  const [analyzing, setAnalyzing] = useState(false);

  const [sharedAId, setSharedAId] = useState('');
  const [sharedBId, setSharedBId] = useState('');
  const [sharedResult, setSharedResult] = useState<SharedConnectionResult | null>(null);

  const [showAddEdge, setShowAddEdge] = useState(false);
  const [srcId, setSrcId] = useState('');
  const [dstId, setDstId] = useState('');
  const [relType, setRelType] = useState('Associated With');
  const [relDesc, setRelDesc] = useState('');
  const [relConfidence, setRelConfidence] = useState('Corroborated');
  const [relWeight, setRelWeight] = useState('1.5');
  const [relCaseId, setRelCaseId] = useState('');
  const [error, setError] = useState('');

  const loadGraphData = useCallback(async () => {
    setError('');
    try {
      const qs = caseFilter ? `?case_id=${encodeURIComponent(caseFilter)}` : '';
      const [entRes, relRes, caseRes] = await Promise.all([
        apiFetch<{ entities: EntityRecord[] }>(`/api/entities${qs}`),
        apiFetch<{ relationships: RelationshipRecord[] }>(`/api/relationships${qs}`),
        apiFetch<{ cases: CaseRecord[] }>('/api/cases'),
      ]);
      setEntities(entRes.entities);
      setRelationships(relRes.relationships);
      setCases(caseRes.cases);
      if (entRes.entities.length >= 2) {
        setPathStart((prev) => prev || entRes.entities[0].id);
        setPathEnd((prev) => prev || entRes.entities[entRes.entities.length - 1].id);
        setSharedAId((prev) => prev || entRes.entities[0].id);
        setSharedBId((prev) => prev || entRes.entities[Math.min(3, entRes.entities.length - 1)].id);
        setSrcId((prev) => prev || entRes.entities[0].id);
        setDstId((prev) => prev || entRes.entities[1].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load relationship graph.');
    }
  }, [caseFilter]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadGraphData();
    });
    return () => {
      active = false;
    };
  }, [loadGraphData]);

  // Mount & update Cytoscape.js graph
  useEffect(() => {
    let active = true;
    async function renderGraph() {
      if (!cyContainerRef.current) return;
      const cytoscape = (await import('cytoscape')).default;
      if (!active || !cyContainerRef.current) return;

      if (cyInstanceRef.current) {
        cyInstanceRef.current.destroy();
        cyInstanceRef.current = null;
      }

      const entityMap = new Map(entities.map((e) => [e.id, e]));
      const nodeIds = new Set<string>(entities.map((e) => e.id));
      for (const r of relationships) {
        nodeIds.add(r.source_entity_id);
        nodeIds.add(r.target_entity_id);
      }

      const elements: import('cytoscape').ElementDefinition[] = [];
      for (const nid of nodeIds) {
        const ent = entityMap.get(nid);
        const label = ent?.name || nid;
        const type = ent?.entity_type || 'Event';
        elements.push({
          data: {
            id: nid,
            label,
            type,
            color: TYPE_NODE_COLORS[type] || '#06b6d4',
          },
        });
      }
      for (const rel of relationships) {
        elements.push({
          data: {
            id: rel.id,
            source: rel.source_entity_id,
            target: rel.target_entity_id,
            label: rel.relation_type,
            confidence: rel.confidence,
          },
        });
      }

      const cy = cytoscape({
        container: cyContainerRef.current,
        elements,
        style: [
          {
            selector: 'node',
            style: {
              'background-color': 'data(color)',
              label: 'data(label)',
              color: '#e2e8f0',
              'font-size': '11px',
              'font-family': 'Public Sans, sans-serif',
              'text-valign': 'bottom',
              'text-margin-y': 7,
              'text-max-width': '120px',
              'text-wrap': 'ellipsis',
              'text-background-color': '#080D14',
              'text-background-opacity': 0.9,
              'text-background-padding': '3px',
              width: 26,
              height: 26,
              'border-width': 2,
              'border-color': '#080D14',
            },
          },
          {
            selector: 'node:selected',
            style: {
              'border-color': '#22d3ee',
              'border-width': 3,
              width: 32,
              height: 32,
            },
          },
          {
            selector: 'edge',
            style: {
              width: 1.75,
              'line-color': '#1e3a5f',
              'target-arrow-color': '#06b6d4',
              'target-arrow-shape': 'triangle',
              'curve-style': 'bezier',
              label: 'data(label)',
              'font-size': '9px',
              color: '#94a3b8',
              'text-rotation': 'autorotate',
              'text-background-color': '#080D14',
              'text-background-opacity': 0.85,
              'text-background-padding': '2px',
            },
          },
        ],
        layout: {
          name: 'cose',
          animate: false,
          padding: 45,
          nodeRepulsion: () => 24000,
          idealEdgeLength: () => 145,
          edgeElasticity: () => 100,
        },
      });

      cy.on('tap', 'node', (evt) => {
        const id = evt.target.id();
        const found = entityMap.get(id) || null;
        setSelectedEntity(found);
      });

      cyInstanceRef.current = cy;
    }

    renderGraph();
    return () => {
      active = false;
      if (cyInstanceRef.current) {
        cyInstanceRef.current.destroy();
        cyInstanceRef.current = null;
      }
    };
  }, [entities, relationships]);

  async function runCppGraphAnalysis() {
    setAnalyzing(true);
    setError('');
    try {
      const res = await apiFetch<{ analysis: GraphAnalysisPayload }>('/api/relationships/analyze', {
        method: 'POST',
        body: JSON.stringify({
          case_id: caseFilter || undefined,
          path_start: pathStart || undefined,
          path_end: pathEnd || undefined,
        }),
      });
      setAnalysis(res.analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Graph analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  }

  function handleFindSharedConnections() {
    if (!sharedAId || !sharedBId || sharedAId === sharedBId) {
      setError('Select two distinct entities to inspect shared connections.');
      return;
    }
    setError('');
    const result = findSharedConnections(entities, relationships, sharedAId, sharedBId);
    setSharedResult(result);

    if (cyInstanceRef.current) {
      const cy = cyInstanceRef.current;
      cy.nodes().unselect();
      const highlightIds = new Set<string>([
        sharedAId,
        sharedBId,
        ...result.sharedNeighbors.map((n) => n.entity_id),
      ]);
      highlightIds.forEach((nid) => {
        cy.getElementById(nid).select();
      });
    }
  }

  async function handleAddRelationship(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/relationships', {
        method: 'POST',
        body: JSON.stringify({
          source_entity_id: srcId,
          target_entity_id: dstId,
          relation_type: relType,
          description: relDesc,
          confidence: relConfidence,
          weight: Number(relWeight) || 1.0,
          case_id: relCaseId || caseFilter || null,
        }),
      });
      setShowAddEdge(false);
      setRelDesc('');
      await loadGraphData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to link entities.');
    }
  }

  async function handleDeleteEdge(id: string) {
    try {
      await apiFetch(`/api/relationships/${id}`, { method: 'DELETE' });
      await loadGraphData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete relationship.');
    }
  }

  function exportGraphJson() {
    const payload = {
      exported_at: new Date().toISOString(),
      entities,
      relationships,
      cpp_analysis: analysis,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-sentinel-graph-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const entityNameMap = new Map(entities.map((e) => [e.id, e.name]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Relationship Analysis Engine
          </h2>
          <p className="text-xs text-slate-400">
            Cytoscape.js interactive network visualization backed by SENTINEL CORE C++20 graph
            analytics
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter graph by case"
            value={caseFilter}
            onChange={(e) => setCaseFilter(e.target.value)}
            className="rounded border border-cyan-500/25 bg-[#0E1621] px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="">All Cases</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.case_ref}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => cyInstanceRef.current?.fit(undefined, 30)}
            className="inline-flex items-center gap-1 rounded border border-cyan-500/25 bg-[#0E1621] px-2.5 py-1.5 text-xs text-slate-300 hover:text-cyan-300"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>Fit Graph</span>
          </button>
          <button
            type="button"
            onClick={exportGraphJson}
            className="inline-flex items-center gap-1 rounded border border-cyan-500/25 bg-[#0E1621] px-2.5 py-1.5 text-xs text-slate-300 hover:text-cyan-300"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => setShowAddEdge(true)}
              className="inline-flex items-center gap-1 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Link Entities</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Cytoscape Canvas */}
        <div className="xl:col-span-8 rounded border border-cyan-500/25 bg-[#0E1621] p-3">
          <div
            ref={cyContainerRef}
            data-testid="cytoscape-canvas"
            className="h-[460px] w-full rounded border border-cyan-500/15 bg-[#070C12]"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>
              Nodes: <strong className="font-mono text-slate-200">{entities.length}</strong> ·
              Documented Links:{' '}
              <strong className="font-mono text-slate-200">{relationships.length}</strong>
            </span>
            <div className="flex flex-wrap gap-3">
              {Object.entries(TYPE_NODE_COLORS).map(([t, hex]) => (
                <span key={t} className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: hex }} />
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Right Analysis & Detail Panel */}
        <div className="space-y-4 xl:col-span-4">
          <section className="rounded border border-cyan-500/25 bg-[#0E1621] p-3.5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <Cpu className="h-3.5 w-3.5" />
                <span>SENTINEL CORE C++20 Analysis</span>
              </h3>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Path Origin</label>
                <select
                  aria-label="Shortest path origin"
                  value={pathStart}
                  onChange={(e) => setPathStart(e.target.value)}
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2 py-1 text-xs text-slate-200"
                >
                  {entities.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Path Target</label>
                <select
                  aria-label="Shortest path target"
                  value={pathEnd}
                  onChange={(e) => setPathEnd(e.target.value)}
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2 py-1 text-xs text-slate-200"
                >
                  {entities.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              onClick={runCppGraphAnalysis}
              disabled={analyzing || entities.length === 0}
              className="mt-3 w-full rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
            >
              {analyzing ? 'Running C++20 Engine...' : 'Run C++20 Graph Calculations'}
            </button>

            {analysis && (
              <div className="mt-3 space-y-2.5 border-t border-cyan-500/15 pt-3 text-xs">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded bg-[#080D14] p-2">
                    <div className="font-mono text-sm font-semibold text-cyan-300">
                      {analysis.connected_components}
                    </div>
                    <div className="text-[10px] text-slate-400">Clusters</div>
                  </div>
                  <div className="rounded bg-[#080D14] p-2">
                    <div className="font-mono text-sm font-semibold text-slate-100">
                      {(analysis.density * 100).toFixed(1)}%
                    </div>
                    <div className="text-[10px] text-slate-400">Density</div>
                  </div>
                  <div className="rounded bg-[#080D14] p-2">
                    <div className="font-mono text-sm font-semibold text-amber-400">
                      {analysis.bridges.length}
                    </div>
                    <div className="text-[10px] text-slate-400">Bridges</div>
                  </div>
                </div>
                <div className="rounded bg-[#080D14] p-2.5">
                  <div className="text-[11px] font-medium text-slate-300">Shortest Path</div>
                  <div className="mt-1 font-mono text-[11px] text-cyan-300">
                    {analysis.path_found
                      ? analysis.shortest_path
                          .map((nid) => entityNameMap.get(nid) || nid)
                          .join(' -> ')
                      : 'No path connects selected nodes.'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-300">Top Degree Centrality</div>
                  <ul className="mt-1 space-y-1">
                    {analysis.centralities.slice(0, 4).map((c) => (
                      <li
                        key={c.node_id}
                        className="flex items-center justify-between text-[11px] text-slate-300"
                      >
                        <span className="truncate">{entityNameMap.get(c.node_id) || c.node_id}</span>
                        <span className="font-mono text-cyan-300 shrink-0">
                          deg={c.degree} · w={c.weighted_score.toFixed(1)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </section>

          {/* Identify Shared Connections */}
          <section className="rounded border border-cyan-500/25 bg-[#0E1621] p-3.5">
            <h3 className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-cyan-300">
              <GitMerge className="h-3.5 w-3.5" />
              <span>Identify Shared Connections</span>
            </h3>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Entity A</label>
                <select
                  aria-label="Shared connection Entity A"
                  value={sharedAId}
                  onChange={(e) => setSharedAId(e.target.value)}
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2 py-1 text-xs text-slate-200"
                >
                  {entities.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Entity B</label>
                <select
                  aria-label="Shared connection Entity B"
                  value={sharedBId}
                  onChange={(e) => setSharedBId(e.target.value)}
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2 py-1 text-xs text-slate-200"
                >
                  {entities.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              onClick={handleFindSharedConnections}
              disabled={entities.length < 2}
              className="mt-2.5 w-full rounded border border-cyan-400/50 bg-cyan-600/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50"
            >
              Find Shared Connections
            </button>

            {sharedResult && (
              <div className="mt-3 space-y-2 border-t border-cyan-500/15 pt-2.5 text-xs">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-slate-400">Direct Links:</span>
                  <span className="text-cyan-300">{sharedResult.directLinks.length}</span>
                </div>
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-slate-400">Shared Neighbors:</span>
                  <span className="text-emerald-400 font-semibold">
                    {sharedResult.sharedNeighbors.length}
                  </span>
                </div>
                {sharedResult.sharedNeighbors.length === 0 ? (
                  <p className="rounded bg-[#080D14] p-2 text-[11px] text-slate-400">
                    No immediate shared intermediaries found between the selected pair.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {sharedResult.sharedNeighbors.map((sn) => (
                      <li
                        key={sn.entity_id}
                        className="rounded border border-cyan-500/20 bg-[#080D14] p-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-100">{sn.entity_name}</span>
                          <span className="font-mono text-[10px] text-cyan-300">
                            {sn.entity_type}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-[10px] text-slate-400">
                          A -&gt; [{sn.link_from_a}] · B -&gt; [{sn.link_from_b}]
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          <section className="rounded border border-cyan-500/25 bg-[#0E1621] p-3.5">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-cyan-300">
              Selected Node Detail
            </h3>
            {!selectedEntity ? (
              <p className="mt-2 text-xs text-slate-400">
                Click any node in the graph to inspect its entity dossier.
              </p>
            ) : (
              <div className="mt-2 space-y-1.5 text-xs">
                <div className="font-semibold text-slate-100">{selectedEntity.name}</div>
                <div className="text-[11px] text-cyan-300">
                  {selectedEntity.entity_type} · {selectedEntity.risk_tier}
                </div>
                <p className="text-slate-300">{selectedEntity.summary}</p>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Relationship History Table */}
      <div className="overflow-x-auto rounded border border-cyan-500/25 bg-[#0E1621]">
        <div className="border-b border-cyan-500/20 px-3.5 py-2.5 text-xs font-semibold text-slate-200">
          Documented Relationship History ({relationships.length})
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-cyan-500/15 bg-[#0B121C] text-[11px] uppercase text-slate-400">
            <tr>
              <th className="px-3 py-2">Source</th>
              <th className="px-3 py-2">Relationship</th>
              <th className="px-3 py-2">Target</th>
              <th className="px-3 py-2">Confidence</th>
              <th className="px-3 py-2">Description</th>
              {canDelete && <th className="px-3 py-2 text-right">Remove</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-cyan-500/10">
            {relationships.map((r) => (
              <tr key={r.id} className="hover:bg-[#141F2E]">
                <td className="px-3 py-2 font-medium text-slate-100">{r.source_name}</td>
                <td className="px-3 py-2 font-mono text-cyan-300">{r.relation_type}</td>
                <td className="px-3 py-2 font-medium text-slate-100">{r.target_name}</td>
                <td className="px-3 py-2 text-slate-300">{r.confidence}</td>
                <td className="px-3 py-2 text-slate-400">{r.description}</td>
                {canDelete && (
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      aria-label={`Remove relationship ${r.relation_type}`}
                      onClick={() => handleDeleteEdge(r.id)}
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
      </div>

      {showAddEdge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-label="Create documented relationship"
            className="w-full max-w-lg rounded border border-cyan-500/30 bg-[#0E1621] p-5"
          >
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Document Entity Relationship
            </h3>
            <form onSubmit={handleAddRelationship} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Source Entity</label>
                  <select
                    value={srcId}
                    onChange={(e) => setSrcId(e.target.value)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    {entities.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Target Entity</label>
                  <select
                    value={dstId}
                    onChange={(e) => setDstId(e.target.value)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    {entities.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Type</label>
                  <input
                    type="text"
                    required
                    value={relType}
                    onChange={(e) => setRelType(e.target.value)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Confidence</label>
                  <select
                    value={relConfidence}
                    onChange={(e) => setRelConfidence(e.target.value)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    <option value="Verified">Verified</option>
                    <option value="Corroborated">Corroborated</option>
                    <option value="Unconfirmed">Unconfirmed</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Weight</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="10"
                    value={relWeight}
                    onChange={(e) => setRelWeight(e.target.value)}
                    className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Linked Case</label>
                <select
                  value={relCaseId}
                  onChange={(e) => setRelCaseId(e.target.value)}
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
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
                <label className="mb-1 block text-xs text-slate-300">Evidence Justification</label>
                <textarea
                  rows={2}
                  required
                  value={relDesc}
                  onChange={(e) => setRelDesc(e.target.value)}
                  className="w-full rounded border border-cyan-500/25 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddEdge(false)}
                  className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
                >
                  Save Relationship
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
