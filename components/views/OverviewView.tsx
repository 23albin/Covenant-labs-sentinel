'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bot,
  Clock,
  Download,
  FileCheck,
  FileText,
  FolderKanban,
  Globe2,
  Grid,
  Network,
  RefreshCw,
  Route,
  Search,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import { apiDownloadExecutable, apiFetch } from '@/lib/api-client';
import type {
  DashboardPayload,
  GeoCategory,
  GeoMarkerRecord,
  NavSection,
  PersonnelRecord,
} from '@/types/sentinel';
import LeafletMap from '@/components/LeafletMap';

interface OverviewViewProps {
  onNavigate: (section: NavSection) => void;
  onInspectPerson?: (queryText: string) => void;
}

export default function OverviewView({ onNavigate, onInspectPerson }: OverviewViewProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Center pane mode: 'hub' matches screenshot orbital view, 'map' opens inline Leaflet map
  const [centerMode, setCenterMode] = useState<'hub' | 'map'>('hub');
  const [hubQuery, setHubQuery] = useState('');
  const [quickPeople, setQuickPeople] = useState<PersonnelRecord[]>([]);

  // Selected entity for Left mini-graph & Right Inspector
  const [selectedEntityId, setSelectedEntityId] = useState<string>('');
  const [inspectorTab, setInspectorTab] = useState<'entity' | 'people'>('entity');

  // Tactical map controls
  const [showRoutes, setShowRoutes] = useState(true);
  const [showGridOverlay, setShowGridOverlay] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<GeoCategory | 'ALL'>('ALL');
  const [selectedMarker, setSelectedMarker] = useState<GeoMarkerRecord | null>(null);
  const [downloadingExe, setDownloadingExe] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await apiFetch<DashboardPayload>('/api/dashboard');
      setData(payload);
      if (payload.geo_markers.length > 0) {
        setSelectedMarker((prev) => prev ?? payload.geo_markers[0]);
      }
      if (payload.top_entities.length > 0) {
        setSelectedEntityId((prev) => prev || payload.top_entities[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load command dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadDashboard();
    });
    return () => {
      active = false;
    };
  }, [loadDashboard]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      apiFetch<{ personnel: PersonnelRecord[] }>(
        `/api/personnel?q=${encodeURIComponent(hubQuery)}`
      )
        .then((res) => {
          if (active) setQuickPeople(res.personnel.slice(0, 4));
        })
        .catch(() => {
          if (active) setQuickPeople([]);
        });
    }, 90);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [hubQuery]);

  // Mini network SVG positions computed deterministically from real entities & relationships
  const miniGraph = useMemo(() => {
    const ents = data?.graph_preview?.entities ?? [];
    const rels = data?.graph_preview?.relationships ?? [];
    const width = 280;
    const height = 190;
    const cx = width / 2;
    const cy = height / 2;

    const coords = new Map<string, { x: number; y: number }>();
    ents.forEach((e, idx) => {
      if (idx === 0) {
        coords.set(e.id, { x: cx, y: cy });
      } else {
        const angle = ((idx - 1) / Math.max(1, ents.length - 1)) * Math.PI * 2 - Math.PI / 2;
        const rx = idx % 2 === 0 ? 105 : 78;
        const ry = idx % 2 === 0 ? 68 : 54;
        coords.set(e.id, {
          x: cx + Math.cos(angle) * rx,
          y: cy + Math.sin(angle) * ry,
        });
      }
    });

    return { ents, rels, coords, width, height };
  }, [data]);

  // 6-axis Risk Assessment Radar Chart geometry
  const radarGeometry = useMemo(() => {
    const axes = data?.radar_axes ?? [];
    const cx = 120;
    const cy = 92;
    const radius = 64;
    const rings = [0.33, 0.66, 1];

    const pointAt = (index: number, ratio: number) => {
      const total = Math.max(3, axes.length);
      const angle = (index / total) * Math.PI * 2 - Math.PI / 2;
      return {
        x: cx + Math.cos(angle) * radius * ratio,
        y: cy + Math.sin(angle) * radius * ratio,
      };
    };

    const ringPolygons = rings.map((r) =>
      axes
        .map((_, idx) => {
          const pt = pointAt(idx, r);
          return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
        })
        .join(' ')
    );

    const valuePoints = axes.map((ax, idx) => pointAt(idx, ax.score / 100));
    const valuePolygon = valuePoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    const labelPoints = axes.map((ax, idx) => {
      const pt = pointAt(idx, 1.24);
      return { ...ax, x: pt.x, y: pt.y };
    });

    return { axes, cx, cy, ringPolygons, valuePoints, valuePolygon, labelPoints, pointAt };
  }, [data]);

  if (loading && !data) {
    return (
      <div className="space-y-2.5">
        <div className="h-10 animate-pulse rounded-[2px] border border-cyan-500/20 bg-[#080E16]" />
        <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-12">
          <div className="h-[430px] xl:col-span-3 animate-pulse rounded-[2px] border border-cyan-500/20 bg-[#080E16]" />
          <div className="h-[430px] xl:col-span-6 animate-pulse rounded-[2px] border border-cyan-500/20 bg-[#080E16]" />
          <div className="h-[430px] xl:col-span-3 animate-pulse rounded-[2px] border border-cyan-500/20 bg-[#080E16]" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-[2px] border border-rose-500/40 bg-rose-950/25 p-3 font-mono text-xs text-rose-300">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const totalCases = Math.max(1, data.metrics.total_cases);
  const filteredMarkers =
    categoryFilter === 'ALL'
      ? data.geo_markers
      : data.geo_markers.filter((m) => m.category === categoryFilter);

  const selectedEntity =
    data.top_entities.find((e) => e.id === selectedEntityId) ||
    data.graph_preview?.entities.find((e) => e.id === selectedEntityId) ||
    data.top_entities[0] ||
    null;

  const selectedDegree =
    data.top_entities.find((e) => e.id === selectedEntity?.id)?.degree ??
    data.graph_preview?.relationships.filter(
      (r) => r.source_entity_id === selectedEntity?.id || r.target_entity_id === selectedEntity?.id
    ).length ??
    0;

  const memHealth = data.system_health.find((h) => h.component.includes('In-Memory'));
  const cppHealth = data.system_health.find((h) => h.component.includes('C++20'));

  async function triggerExeDownload() {
    setDownloadingExe(true);
    setError('');
    try {
      await apiDownloadExecutable('/api/downloads/windows-exe', 'covenant_cyber_x64.exe');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download .exe package.');
    } finally {
      setDownloadingExe(false);
    }
  }

  return (
    <div className="space-y-2.5">
      {/* Dense Live Telemetry Strip matching Reference Screenshot Header Sub-bar */}
      <div className="grid grid-cols-2 gap-1.5 rounded-[2px] border border-cyan-500/30 bg-[#070D15] px-3 py-2 sm:grid-cols-4 lg:grid-cols-8 items-center">
        <div>
          <div className="font-mono text-[9px] uppercase text-slate-500">Active Cases</div>
          <div className="font-mono text-xs font-semibold text-cyan-300">
            {data.metrics.active_cases} / {data.metrics.total_cases}
          </div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase text-slate-500">Open Queue</div>
          <div className="font-mono text-xs font-semibold text-amber-400">
            {data.metrics.open_investigations} open
          </div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase text-slate-500">Indexed Nodes</div>
          <div className="font-mono text-xs font-semibold text-slate-100">
            {data.metrics.total_entities} entities
          </div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase text-slate-500">Graph Edges</div>
          <div className="font-mono text-xs font-semibold text-teal-300">
            {data.metrics.total_relationships} links
          </div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase text-slate-500">Evidence Vault</div>
          <div className="font-mono text-xs font-semibold text-emerald-400">
            {data.metrics.evidence_records} SHA-256
          </div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase text-slate-500">Storage Mode</div>
          <div
            className={`font-mono text-xs font-semibold ${
              memHealth?.status === 'Nominal' ? 'text-emerald-400' : 'text-cyan-300'
            }`}
          >
            In-Memory
          </div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase text-slate-500">C++20 Core</div>
          <div
            className={`font-mono text-xs font-semibold ${
              cppHealth?.status === 'Nominal' ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {cppHealth?.status ?? 'Nominal'}
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-cyan-500/40 bg-[#0B1522] px-2.5 py-1 font-mono text-[10px] font-medium text-cyan-300 hover:bg-cyan-500/15 whitespace-nowrap"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Upper 3-Column Row: Left Mini-Graph (3), Center Orbital Command Hub / Map (6), Right Inspector (3) */}
      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-12 items-stretch">
        {/* UPPER LEFT: Relationship Network Visual + Target Summary */}
        <section className="xl:col-span-3 flex flex-col justify-between rounded-[2px] border border-cyan-500/30 bg-[#080E16] p-3">
          <div>
            <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
              <div className="flex items-center gap-1.5">
                <Network className="h-3.5 w-3.5 text-cyan-400" />
                <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                  Graph Topology
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('relationships')}
                className="font-mono text-[10px] text-teal-300 hover:underline"
              >
                Full Graph
              </button>
            </div>

            <div className="mt-2 rounded-[2px] border border-cyan-500/20 bg-[#04070B] p-1.5">
              {miniGraph.ents.length === 0 ? (
                <div className="flex h-[190px] flex-col items-center justify-center px-3 text-center font-mono text-[10px] text-slate-500">
                  <span>No entities or links recorded.</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('entities')}
                    className="mt-2 rounded-[2px] border border-cyan-500/35 px-2.5 py-1 text-cyan-300 hover:bg-cyan-500/10"
                  >
                    Add Entities
                  </button>
                </div>
              ) : (
                <svg
                  viewBox={`0 0 ${miniGraph.width} ${miniGraph.height}`}
                  className="h-[190px] w-full"
                  role="img"
                  aria-label="Entity relationship topology preview"
                >
                  {miniGraph.rels.map((rel) => {
                    const s = miniGraph.coords.get(rel.source_entity_id);
                    const t = miniGraph.coords.get(rel.target_entity_id);
                    if (!s || !t) return null;
                    const isHighlighted =
                      selectedEntity &&
                      (rel.source_entity_id === selectedEntity.id ||
                        rel.target_entity_id === selectedEntity.id);
                    return (
                      <line
                        key={rel.id}
                        x1={s.x}
                        y1={s.y}
                        x2={t.x}
                        y2={t.y}
                        stroke={isHighlighted ? '#22d3ee' : '#1e3a5f'}
                        strokeWidth={isHighlighted ? 1.8 : 1}
                        strokeOpacity={isHighlighted ? 0.95 : 0.65}
                      />
                    );
                  })}
                  {miniGraph.ents.map((ent) => {
                    const pos = miniGraph.coords.get(ent.id);
                    if (!pos) return null;
                    const active = selectedEntity?.id === ent.id;
                    const fill =
                      ent.risk_tier === 'Priority'
                        ? '#f59e0b'
                        : ent.risk_tier === 'Elevated'
                        ? '#22d3ee'
                        : '#64748b';
                    return (
                      <g
                        key={ent.id}
                        onClick={() => {
                          setSelectedEntityId(ent.id);
                          setInspectorTab('entity');
                        }}
                        className="cursor-pointer"
                      >
                        <circle
                          cx={pos.x}
                          cy={pos.y}
                          r={active ? 9 : 6.5}
                          fill={fill}
                          stroke={active ? '#e0f2fe' : '#04070B'}
                          strokeWidth={active ? 2 : 1.5}
                        />
                        <text
                          x={pos.x}
                          y={pos.y + 15}
                          textAnchor="middle"
                          fill={active ? '#67e8f9' : '#94a3b8'}
                          fontSize="7.5"
                          fontFamily="monospace"
                        >
                          {ent.name.length > 13 ? `${ent.name.slice(0, 12)}…` : ent.name}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}
            </div>
          </div>

          {selectedEntity && (
            <div className="mt-2.5 rounded-[2px] border border-cyan-500/20 bg-[#04070B] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="truncate font-display text-xs font-semibold text-slate-100">
                  {selectedEntity.name}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('relationships')}
                  className="rounded-[2px] border border-cyan-500/40 px-2 py-0.5 font-mono text-[10px] text-cyan-300 hover:bg-cyan-500/15 shrink-0"
                >
                  Inspect Links
                </button>
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-[10px]">
                <span className="text-slate-400">
                  {selectedEntity.entity_type} · {selectedDegree} links
                </span>
                <span
                  className={
                    selectedEntity.risk_tier === 'Priority'
                      ? 'text-rose-400'
                      : selectedEntity.risk_tier === 'Elevated'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }
                >
                  {selectedEntity.risk_tier}
                </span>
              </div>
              <div className="mt-1.5 h-1 w-full bg-[#080E16]">
                <div
                  className="h-full bg-cyan-400"
                  style={{ width: `${Math.min(100, Math.max(20, selectedDegree * 22))}%` }}
                />
              </div>
            </div>
          )}
        </section>

        {/* UPPER CENTER: Orbital Command Hub matching Reference Image + Toggleable Geospatial Map */}
        <section className="xl:col-span-6 flex flex-col justify-between rounded-[2px] border border-cyan-500/35 bg-[#060B12] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-500/20 pb-2">
            <div className="font-mono text-[10px] text-slate-400">
              Covenant-Cyber Analytical Core · Fictional &amp; Authorised Training Data
            </div>
            <div className="flex items-center gap-1 rounded-[2px] border border-cyan-500/25 bg-[#04070B] p-0.5">
              <button
                type="button"
                onClick={() => setCenterMode('hub')}
                className={`rounded-[2px] px-2.5 py-1 font-mono text-[10px] font-medium whitespace-nowrap ${
                  centerMode === 'hub'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Command Hub
              </button>
              <button
                type="button"
                onClick={() => setCenterMode('map')}
                className={`rounded-[2px] px-2.5 py-1 font-mono text-[10px] font-medium whitespace-nowrap ${
                  centerMode === 'map'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Geospatial Map ({filteredMarkers.length})
              </button>
              <button
                type="button"
                onClick={() => onNavigate('jarvis')}
                className="inline-flex items-center gap-1 rounded-[2px] border border-teal-400/45 bg-teal-500/15 px-2.5 py-1 font-mono text-[10px] font-semibold text-teal-200 hover:bg-teal-500/25 whitespace-nowrap"
              >
                <Bot className="h-3 w-3" />
                <span>JARVIS AI</span>
              </button>
            </div>
          </div>

          {centerMode === 'hub' ? (
            <div className="relative flex flex-1 flex-col items-center justify-center py-2">
              {/* Signature Radial Orbital Rings */}
              <div className="relative flex w-full max-w-[395px] aspect-square flex-col items-center justify-center rounded-full border border-cyan-400/35 bg-[radial-gradient(circle_at_center,rgba(14,35,54,0.65)_0%,rgba(6,11,18,0.96)_72%)] px-6 py-6 shadow-[0_0_50px_rgba(6,182,212,0.08)]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-2.5 rounded-full border border-amber-400/25"
                />

                <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-full border border-cyan-400/45 bg-cyan-500/15 text-cyan-300">
                  <Shield className="h-4 w-4" />
                </div>

                <h2 className="font-display text-lg font-bold tracking-wide text-slate-100 text-center">
                  What would you like to do?
                </h2>
                <p className="mt-0.5 font-mono text-[10px] text-slate-400 text-center">
                  Search personnel or open an analytical module below
                </p>

                <div className="relative mt-3 w-full max-w-[320px]">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    aria-label="Search Covenant-Cyber subjects or cases"
                    value={hubQuery}
                    onChange={(e) => setHubQuery(e.target.value)}
                    placeholder="Search Name or Assigned ID..."
                    className="w-full rounded-[2px] border border-cyan-500/30 bg-[#04070B] py-1.5 pl-8 pr-3 font-mono text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                {/* Live Instant Results when query typed */}
                {hubQuery.trim().length > 0 && (
                  <div className="mt-2 w-full max-w-[320px] rounded-[2px] border border-cyan-500/30 bg-[#04070B] p-1.5 space-y-1 z-10">
                    {quickPeople.length === 0 ? (
                      <div className="px-2 py-1 font-mono text-[10px] text-slate-500">
                        No matching people indexed.
                      </div>
                    ) : (
                      quickPeople.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            onInspectPerson ? onInspectPerson(p.assigned_id) : onNavigate('personnel')
                          }
                          className="flex w-full items-center justify-between rounded-[2px] px-2 py-1 text-left text-[11px] hover:bg-cyan-500/15"
                        >
                          <span className="truncate text-slate-100">{p.full_name}</span>
                          <span className="font-mono text-cyan-300 shrink-0">{p.assigned_id}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* 6 Module Tiles corresponding to the 5 Core Features + People Search */}
                <div className="mt-3.5 grid w-full max-w-[340px] grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('relationships')}
                    className="flex flex-col items-start rounded-[2px] border border-cyan-500/25 bg-[#08101A] p-2 text-left hover:border-cyan-400/60 hover:bg-cyan-500/10"
                  >
                    <Network className="h-3.5 w-3.5 text-cyan-400" />
                    <span className="mt-1 font-mono text-[10px] font-semibold text-slate-100">
                      01 Graph
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('evidence')}
                    className="flex flex-col items-start rounded-[2px] border border-cyan-500/25 bg-[#08101A] p-2 text-left hover:border-cyan-400/60 hover:bg-cyan-500/10"
                  >
                    <FileCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="mt-1 font-mono text-[10px] font-semibold text-slate-100">
                      02 Evidence
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('timeline')}
                    className="flex flex-col items-start rounded-[2px] border border-cyan-500/25 bg-[#08101A] p-2 text-left hover:border-cyan-400/60 hover:bg-cyan-500/10"
                  >
                    <Clock className="h-3.5 w-3.5 text-amber-400" />
                    <span className="mt-1 font-mono text-[10px] font-semibold text-slate-100">
                      03 Timeline
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCenterMode('map')}
                    className="flex flex-col items-start rounded-[2px] border border-cyan-500/25 bg-[#08101A] p-2 text-left hover:border-cyan-400/60 hover:bg-cyan-500/10"
                  >
                    <Globe2 className="h-3.5 w-3.5 text-teal-400" />
                    <span className="mt-1 font-mono text-[10px] font-semibold text-slate-100">
                      04 Map View
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('reports')}
                    className="flex flex-col items-start rounded-[2px] border border-cyan-500/25 bg-[#08101A] p-2 text-left hover:border-cyan-400/60 hover:bg-cyan-500/10"
                  >
                    <FileText className="h-3.5 w-3.5 text-cyan-300" />
                    <span className="mt-1 font-mono text-[10px] font-semibold text-slate-100">
                      05 Reports
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('personnel')}
                    className="flex flex-col items-start rounded-[2px] border border-cyan-500/25 bg-[#08101A] p-2 text-left hover:border-cyan-400/60 hover:bg-cyan-500/10"
                  >
                    <Users className="h-3.5 w-3.5 text-slate-200" />
                    <span className="mt-1 font-mono text-[10px] font-semibold text-slate-100">
                      People DB
                    </span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  aria-label="Filter map markers by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as GeoCategory | 'ALL')}
                  className="rounded-[2px] border border-cyan-500/25 bg-[#04070B] px-2 py-1 font-mono text-[10px] text-slate-200"
                >
                  <option value="ALL">All Sectors</option>
                  <option value="Incident Zone">Incident Zone</option>
                  <option value="Logistics Hub">Logistics Hub</option>
                  <option value="Infrastructure">Infrastructure</option>
                  <option value="Field Office">Field Office</option>
                </select>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowRoutes((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 font-mono text-[10px] ${
                      showRoutes
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300'
                        : 'border-cyan-500/20 bg-[#04070B] text-slate-400'
                    }`}
                  >
                    <Route className="h-3 w-3" />
                    <span>Routes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowGridOverlay((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 font-mono text-[10px] ${
                      showGridOverlay
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300'
                        : 'border-cyan-500/20 bg-[#04070B] text-slate-400'
                    }`}
                  >
                    <Grid className="h-3 w-3" />
                    <span>Grid</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('geospatial')}
                    className="rounded-[2px] border border-cyan-500/35 px-2 py-1 font-mono text-[10px] text-cyan-300 hover:bg-cyan-500/10"
                  >
                    Full Workspace
                  </button>
                </div>
              </div>
              <LeafletMap
                markers={filteredMarkers}
                routes={showRoutes ? data.geo_routes : []}
                showGridOverlay={showGridOverlay}
                heightClass="h-[290px]"
                onSelectMarker={(m) => setSelectedMarker(m)}
              />
              {selectedMarker && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-2.5 py-1.5 font-mono text-[10px]">
                  <span className="font-semibold text-cyan-300">{selectedMarker.title}</span>
                  <span className="text-slate-400">
                    {selectedMarker.linked_events && selectedMarker.linked_events.length > 0
                      ? `Event: ${selectedMarker.linked_events[0].event_timestamp.slice(0, 16)}Z`
                      : `Logged: ${selectedMarker.created_at.slice(0, 10)}`}
                  </span>
                </div>
              )}
            </div>
          )}
        </section>

        {/* UPPER RIGHT: Target / Subject Inspector */}
        <section className="xl:col-span-3 flex flex-col justify-between rounded-[2px] border border-cyan-500/30 bg-[#080E16] p-3">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                Inspector
              </h2>
              <div className="flex gap-1 text-[10px] font-mono">
                <button
                  type="button"
                  onClick={() => setInspectorTab('entity')}
                  className={`rounded-[2px] px-1.5 py-0.5 ${
                    inspectorTab === 'entity'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Entity
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('people')}
                  className={`rounded-[2px] px-1.5 py-0.5 ${
                    inspectorTab === 'people'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  People ({quickPeople.length})
                </button>
              </div>
            </div>

            {inspectorTab === 'entity' ? (
              selectedEntity ? (
                <div className="space-y-2.5">
                  <div>
                    <div className="font-mono text-[9px] uppercase text-slate-500">
                      Target Entity Profile
                    </div>
                    <div className="mt-0.5 font-display text-sm font-semibold text-slate-100">
                      {selectedEntity.name}
                    </div>
                    <div className="font-mono text-[10px] text-cyan-300">
                      {selectedEntity.entity_type} · {selectedEntity.risk_tier} Tier ·{' '}
                      {selectedDegree} links
                    </div>
                  </div>

                  <div className="rounded-[2px] border border-emerald-500/35 bg-emerald-950/15 p-2.5">
                    <div className="font-mono text-[10px] font-semibold uppercase text-emerald-400">
                      Analytical Assessment
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                      {selectedEntity.summary ||
                        'Documented training entity linked to active Covenant-Cyber investigation graph.'}
                    </p>
                  </div>

                  <div>
                    <div className="mb-1.5 font-mono text-[10px] uppercase text-slate-400">
                      Analytical Pipeline
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                      <button
                        type="button"
                        onClick={() => onNavigate('relationships')}
                        className="rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-2 py-1.5 text-left text-slate-300 hover:border-cyan-400/50 hover:text-cyan-300"
                      >
                        1. Shared Links
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('evidence')}
                        className="rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-2 py-1.5 text-left text-slate-300 hover:border-cyan-400/50 hover:text-cyan-300"
                      >
                        2. Verify SHA-256
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('timeline')}
                        className="rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-2 py-1.5 text-left text-slate-300 hover:border-cyan-400/50 hover:text-cyan-300"
                      >
                        3. Audit Timing
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('reports')}
                        className="rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-2 py-1.5 text-left text-slate-300 hover:border-cyan-400/50 hover:text-cyan-300"
                      >
                        4. Compile PDF
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-3 font-mono text-[11px] text-slate-400">
                  No entities indexed yet. Add records via Cases, Personnel Search, or Entity
                  Intelligence.
                </div>
              )
            ) : (
              <div className="space-y-1.5">
                {quickPeople.length === 0 ? (
                  <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-3 font-mono text-[11px] text-slate-400">
                    No personnel records added yet.
                  </div>
                ) : (
                  quickPeople.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() =>
                        onInspectPerson
                          ? onInspectPerson(person.assigned_id)
                          : onNavigate('personnel')
                      }
                      className="flex w-full items-center gap-2 rounded-[2px] border border-cyan-500/20 bg-[#04070B] p-1.5 text-left hover:border-cyan-400/55"
                    >
                      <div className="h-8 w-8 shrink-0 overflow-hidden rounded-[2px] border border-cyan-500/35 bg-[#080E16] flex items-center justify-center font-mono text-[10px] text-cyan-300">
                        {person.image_url ? (
                          <img
                            src={person.image_url}
                            alt={person.full_name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          person.avatar_initials
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-medium text-slate-100">
                            {person.full_name}
                          </span>
                          <span className="font-mono text-[10px] text-cyan-300 shrink-0">
                            {person.assigned_id}
                          </span>
                        </div>
                        <div className="truncate font-mono text-[10px] text-slate-400">
                          {person.occupation}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="mt-3 flex w-full items-center justify-between rounded-[2px] border border-cyan-500/35 bg-[#04070B] px-3 py-1.5 font-mono text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/15"
          >
            <span>Generate Case Dossier</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      </div>

      {/* Lower 3-Column Analytical Deck: Bottom-Left Mission Control (4), Bottom-Center Radar Chart (4), Bottom-Right New Connections (4) */}
      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-12">
        {/* BOTTOM LEFT: Mission Control & Quick Actions */}
        <section className="xl:col-span-4 rounded-[2px] border border-cyan-500/30 bg-[#080E16] p-3">
          <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
            <div className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-cyan-400" />
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                Mission Feed &amp; Case Status
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="font-mono text-[10px] text-teal-300 hover:underline"
            >
              Audit Log
            </button>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            {/* Recent Audit Stream */}
            <div className="space-y-1.5">
              {data.recent_activity.slice(0, 3).map((log) => (
                <div
                  key={log.id}
                  className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2"
                >
                  <div className="flex items-center justify-between gap-1 font-mono text-[9px]">
                    <span className="truncate font-semibold text-amber-400">{log.action}</span>
                    <span className="text-slate-500 shrink-0">{log.created_at.slice(11, 16)}Z</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[10px] text-slate-300">{log.details}</p>
                </div>
              ))}
            </div>

            {/* Quick Action Tiles + Case Status Distribution */}
            <div className="flex flex-col justify-between space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigate('cases')}
                  className="rounded-[2px] border border-cyan-500/25 bg-[#04070B] p-2 text-left hover:border-cyan-400/55"
                >
                  <FolderKanban className="h-3.5 w-3.5 text-cyan-400" />
                  <div className="mt-1 font-mono text-[10px] text-slate-200">Cases</div>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="rounded-[2px] border border-cyan-500/25 bg-[#04070B] p-2 text-left hover:border-cyan-400/55"
                >
                  <Settings className="h-3.5 w-3.5 text-teal-300" />
                  <div className="mt-1 font-mono text-[10px] text-slate-200">Settings</div>
                </button>
                <button
                  type="button"
                  disabled={downloadingExe}
                  onClick={triggerExeDownload}
                  className="col-span-2 flex items-center justify-between rounded-[2px] border border-emerald-500/40 bg-emerald-600/15 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  <span>{downloadingExe ? 'Verifying...' : 'Install Windows .exe'}</span>
                  <Download className="h-3 w-3" />
                </button>
              </div>

              <div className="space-y-1 rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2">
                {data.status_distribution.map((row) => {
                  const pct = Math.round((row.count / totalCases) * 100);
                  return (
                    <div key={row.status} className="font-mono text-[9px]">
                      <div className="flex justify-between text-slate-400">
                        <span>{row.status}</span>
                        <span>{row.count}</span>
                      </div>
                      <div className="mt-0.5 h-1 w-full bg-[#080E16]">
                        <div className="h-full bg-cyan-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* BOTTOM CENTER: Risk Assessment Radar Chart */}
        <section className="xl:col-span-4 rounded-[2px] border border-cyan-500/30 bg-[#080E16] p-3">
          <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
              Risk Assessment Radar Chart
            </h3>
            <span className="font-mono text-[10px] text-teal-300">Live Corpus Telemetry</span>
          </div>

          <div className="mt-1 flex flex-col items-center">
            <svg
              viewBox="0 0 240 185"
              className="h-[175px] w-full max-w-[270px]"
              role="img"
              aria-label="Corpus coverage radar chart across 6 dimensions"
            >
              {radarGeometry.ringPolygons.map((pts, i) => (
                <polygon
                  key={i}
                  points={pts}
                  fill="none"
                  stroke="#16324a"
                  strokeWidth="1"
                />
              ))}
              {radarGeometry.axes.map((ax, idx) => {
                const outer = radarGeometry.pointAt(idx, 1);
                return (
                  <line
                    key={ax.axis}
                    x1={radarGeometry.cx}
                    y1={radarGeometry.cy}
                    x2={outer.x}
                    y2={outer.y}
                    stroke="#16324a"
                    strokeWidth="1"
                  />
                );
              })}
              {radarGeometry.valuePolygon && (
                <polygon
                  points={radarGeometry.valuePolygon}
                  fill="rgba(20, 184, 166, 0.28)"
                  stroke="#2dd4bf"
                  strokeWidth="1.8"
                />
              )}
              {radarGeometry.valuePoints.map((pt, idx) => (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r="3"
                  fill="#22d3ee"
                  stroke="#04070B"
                  strokeWidth="1"
                />
              ))}
              {radarGeometry.labelPoints.map((lbl) => (
                <text
                  key={lbl.axis}
                  x={lbl.x}
                  y={lbl.y + 3}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="8.5"
                  fontFamily="monospace"
                >
                  {lbl.axis}
                </text>
              ))}
            </svg>

            <div className="grid w-full grid-cols-3 gap-1 border-t border-cyan-500/15 pt-1.5 font-mono text-[9px] text-slate-400">
              {radarGeometry.axes.map((ax) => (
                <div key={ax.axis} className="truncate">
                  <span className="text-cyan-300">{ax.axis}:</span> {ax.detail}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* BOTTOM RIGHT: New Connections Feed */}
        <section className="xl:col-span-4 rounded-[2px] border border-cyan-500/30 bg-[#080E16] p-3">
          <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
              New Connections
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('relationships')}
              className="font-mono text-[10px] text-emerald-400 hover:underline"
            >
              Shared Links
            </button>
          </div>

          <div className="mt-2.5 space-y-2">
            {(data.graph_preview?.relationships ?? []).length === 0 ? (
              <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-3 font-mono text-[11px] text-slate-400">
                No relationship edges logged yet.
              </div>
            ) : (
              (data.graph_preview?.relationships ?? []).slice(0, 4).map((rel) => {
                const confColor =
                  rel.confidence === 'Verified'
                    ? 'text-emerald-400'
                    : rel.confidence === 'Corroborated'
                    ? 'text-amber-400'
                    : 'text-rose-400';
                return (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onNavigate('relationships')}
                    className="w-full rounded-[2px] border border-cyan-500/20 bg-[#04070B] p-2 text-left hover:border-cyan-400/50"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <span className={confColor}>{rel.confidence} Link</span>
                      <span className="text-slate-400">{rel.relation_type}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs font-medium text-slate-100">
                      <span className="truncate">{rel.source_name || rel.source_entity_id}</span>
                      <ArrowRight className="h-3 w-3 shrink-0 text-cyan-400" />
                      <span className="truncate text-right text-cyan-300">
                        {rel.target_name || rel.target_entity_id}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
