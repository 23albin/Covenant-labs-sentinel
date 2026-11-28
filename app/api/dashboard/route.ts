import { NextRequest, NextResponse } from 'next/server';
import { computeRadarRiskAxes } from '@/lib/analytics';
import { requireAuth } from '@/lib/auth';
import { probeSentinelCore } from '@/lib/sentinel-bridge';
import { getStore } from '@/lib/store';
import type { CaseStatus, GeoRouteRecord, SystemHealthCheck } from '@/types/sentinel';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const start = Date.now();
  const store = getStore();

  const totalCases = store.cases.length;
  const activeCases = store.cases.filter((c) => c.status === 'Active').length;
  const openInvestigations = store.cases.filter(
    (c) => c.status === 'Open' || c.status === 'Active' || c.status === 'Under Review'
  ).length;
  const fictionalPersonnel = store.personnel.length;
  const evidenceRecords = store.evidence.length;
  const totalEntities = store.entities.length;
  const totalRelationships = store.relationships.length;
  const auditEvents = store.auditLogs.length;

  const statusDistribution: { status: CaseStatus; count: number }[] = (
    ['Open', 'Active', 'Under Review', 'Closed'] as CaseStatus[]
  ).map((status) => ({
    status,
    count: store.cases.filter((c) => c.status === status).length,
  }));

  const caseMap = new Map(store.cases.map((c) => [c.id, c]));
  const entityMap = new Map(store.entities.map((e) => [e.id, e]));

  const recentActivity = [...store.auditLogs]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 8);

  const latestReports = [...store.reports]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 5)
    .map((r) => {
      const c = caseMap.get(r.case_id);
      return {
        ...r,
        case_ref: c?.case_ref,
        case_title: c?.title,
      };
    });

  const evidenceRegister = [...store.evidence]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 6)
    .map((e) => ({
      id: e.id,
      title: e.title,
      sha256_hash: e.sha256_hash,
      integrity_status: e.integrity_status,
      version: e.version,
      case_ref: e.case_id ? caseMap.get(e.case_id)?.case_ref ?? null : null,
    }));

  const topEntities = store.entities
    .map((e) => ({
      id: e.id,
      name: e.name,
      entity_type: e.entity_type,
      risk_tier: e.risk_tier,
      summary: e.summary,
      degree: store.relationships.filter(
        (r) => r.source_entity_id === e.id || r.target_entity_id === e.id
      ).length,
    }))
    .sort((a, b) => b.degree - a.degree)
    .slice(0, 6);

  const geoMarkers = [...store.geoMarkers]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((m) => ({
      ...m,
      case_ref: m.case_id ? caseMap.get(m.case_id)?.case_ref ?? null : null,
      linked_events: m.case_id
        ? store.timelineEvents
            .filter((t) => t.case_id === m.case_id)
            .sort((a, b) => a.event_timestamp.localeCompare(b.event_timestamp))
            .map((t) => ({ id: t.id, title: t.title, event_timestamp: t.event_timestamp }))
        : [],
    }));

  const geoRoutes: GeoRouteRecord[] = [...store.geoRoutes]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((r) => ({
      ...r,
      case_ref: r.case_id ? caseMap.get(r.case_id)?.case_ref ?? null : null,
    }));

  const previewEntities = store.entities.slice(0, 10);
  const previewRelationships = [...store.relationships]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 10)
    .map((r) => {
      const s = entityMap.get(r.source_entity_id);
      const t = entityMap.get(r.target_entity_id);
      return {
        ...r,
        source_name: s?.name ?? r.source_entity_id,
        source_type: s?.entity_type,
        target_name: t?.name ?? r.target_entity_id,
        target_type: t?.entity_type,
      };
    });

  const priorityEntities = store.entities.filter((e) => e.risk_tier === 'Priority').length;
  const incidentMarkers = store.geoMarkers.filter((g) => g.category === 'Incident Zone').length;
  const timelineEvents = store.timelineEvents.length;

  const radarAxes = computeRadarRiskAxes({
    priorityEntities,
    totalEntities,
    totalRelationships,
    incidentMarkers,
    totalMarkers: geoMarkers.length,
    timelineEvents,
    personnelCount: fictionalPersonnel,
    evidenceCount: evidenceRecords,
    activeCases,
    totalCases,
  });

  const memLatency = Date.now() - start;
  const cppProbe = await probeSentinelCore();

  const systemHealth: SystemHealthCheck[] = [
    {
      component: 'In-Memory Workspace',
      status: 'Nominal',
      detail: `Single-user zero-DB session (${totalCases} cases, ${evidenceRecords} artifacts)`,
      latency_ms: memLatency,
    },
    {
      component: 'SENTINEL CORE (C++20)',
      status: cppProbe.available ? 'Nominal' : 'Degraded',
      detail: cppProbe.detail,
      latency_ms: cppProbe.latency_ms,
    },
    {
      component: 'Access Mode',
      status: 'Nominal',
      detail: 'Solo local workstation (no accounts / no login)',
      latency_ms: 0,
    },
  ];

  return NextResponse.json({
    metrics: {
      active_cases: activeCases,
      total_cases: totalCases,
      fictional_personnel: fictionalPersonnel,
      evidence_records: evidenceRecords,
      open_investigations: openInvestigations,
      total_entities: totalEntities,
      total_relationships: totalRelationships,
      audit_events: auditEvents,
    },
    status_distribution: statusDistribution,
    recent_activity: recentActivity,
    latest_reports: latestReports,
    evidence_register: evidenceRegister,
    top_entities: topEntities,
    graph_preview: {
      entities: previewEntities,
      relationships: previewRelationships,
    },
    radar_axes: radarAxes,
    operator_activity: [],
    geo_markers: geoMarkers,
    geo_routes: geoRoutes,
    system_health: systemHealth,
  });
}
