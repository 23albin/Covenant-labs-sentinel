import type { CaseRecord, CaseStatus, TimelineEventRecord } from '@/types/sentinel';
import { CASE_STATUSES } from './validation';

export function computeStatusDistribution(
  cases: Pick<CaseRecord, 'status'>[]
): { status: CaseStatus; count: number; percentage: number }[] {
  const counts = new Map<CaseStatus, number>();
  for (const st of CASE_STATUSES) counts.set(st, 0);
  for (const c of cases) {
    counts.set(c.status, (counts.get(c.status) ?? 0) + 1);
  }
  const total = cases.length || 1;
  return CASE_STATUSES.map((status) => {
    const count = counts.get(status) ?? 0;
    return {
      status,
      count,
      percentage: Math.round((count / total) * 100),
    };
  });
}

export function sortTimelineChronologically(
  events: TimelineEventRecord[],
  ascending = true
): TimelineEventRecord[] {
  return [...events].sort((a, b) => {
    const ta = new Date(a.event_timestamp).getTime();
    const tb = new Date(b.event_timestamp).getTime();
    return ascending ? ta - tb : tb - ta;
  });
}

export function filterTimelineByDateRange(
  events: TimelineEventRecord[],
  fromDate?: string,
  toDate?: string
): TimelineEventRecord[] {
  const fromMs = fromDate ? new Date(fromDate).getTime() : Number.NEGATIVE_INFINITY;
  const toMs = toDate ? new Date(`${toDate}T23:59:59.999Z`).getTime() : Number.POSITIVE_INFINITY;
  return events.filter((ev) => {
    const t = new Date(ev.event_timestamp).getTime();
    return t >= fromMs && t <= toMs;
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface SharedConnectionResult {
  entityAId: string;
  entityBId: string;
  directLinks: {
    id: string;
    relation_type: string;
    confidence: string;
    description: string;
  }[];
  sharedNeighbors: {
    entity_id: string;
    entity_name: string;
    entity_type: string;
    risk_tier: string;
    link_from_a: string;
    link_from_b: string;
    shared_case: boolean;
  }[];
  sameCase: boolean;
  sharedCaseRef: string | null;
}

export function findSharedConnections(
  entities: {
    id: string;
    name: string;
    entity_type: string;
    risk_tier: string;
    case_id: string | null;
    case_ref?: string | null;
  }[],
  relationships: {
    id: string;
    source_entity_id: string;
    target_entity_id: string;
    relation_type: string;
    confidence: string;
    description: string;
  }[],
  entityAId: string,
  entityBId: string
): SharedConnectionResult {
  const entityMap = new Map(entities.map((e) => [e.id, e]));
  const aNeighbors = new Map<string, string[]>();
  const bNeighbors = new Map<string, string[]>();
  const directLinks: SharedConnectionResult['directLinks'] = [];

  for (const r of relationships) {
    const isDirect =
      (r.source_entity_id === entityAId && r.target_entity_id === entityBId) ||
      (r.source_entity_id === entityBId && r.target_entity_id === entityAId);
    if (isDirect) {
      directLinks.push({
        id: r.id,
        relation_type: r.relation_type,
        confidence: r.confidence,
        description: r.description,
      });
    }
    if (r.source_entity_id === entityAId) {
      const list = aNeighbors.get(r.target_entity_id) ?? [];
      list.push(r.relation_type);
      aNeighbors.set(r.target_entity_id, list);
    } else if (r.target_entity_id === entityAId) {
      const list = aNeighbors.get(r.source_entity_id) ?? [];
      list.push(r.relation_type);
      aNeighbors.set(r.source_entity_id, list);
    }

    if (r.source_entity_id === entityBId) {
      const list = bNeighbors.get(r.target_entity_id) ?? [];
      list.push(r.relation_type);
      bNeighbors.set(r.target_entity_id, list);
    } else if (r.target_entity_id === entityBId) {
      const list = bNeighbors.get(r.source_entity_id) ?? [];
      list.push(r.relation_type);
      bNeighbors.set(r.source_entity_id, list);
    }
  }

  const sharedNeighbors: SharedConnectionResult['sharedNeighbors'] = [];
  const entityA = entityMap.get(entityAId);
  const entityB = entityMap.get(entityBId);

  for (const [neighborId, linksA] of aNeighbors.entries()) {
    if (neighborId === entityAId || neighborId === entityBId) continue;
    const linksB = bNeighbors.get(neighborId);
    if (!linksB || linksB.length === 0) continue;
    const node = entityMap.get(neighborId);
    if (!node) continue;
    sharedNeighbors.push({
      entity_id: neighborId,
      entity_name: node.name,
      entity_type: node.entity_type,
      risk_tier: node.risk_tier,
      link_from_a: linksA.join(', '),
      link_from_b: linksB.join(', '),
      shared_case: Boolean(
        node.case_id &&
          (node.case_id === entityA?.case_id || node.case_id === entityB?.case_id)
      ),
    });
  }

  const sameCase = Boolean(entityA?.case_id && entityA.case_id === entityB?.case_id);
  return {
    entityAId,
    entityBId,
    directLinks,
    sharedNeighbors,
    sameCase,
    sharedCaseRef: sameCase ? entityA?.case_ref ?? null : null,
  };
}

export interface RadarRiskAxis {
  axis: string;
  score: number;
  raw_count: number;
  detail: string;
}

export function computeRadarRiskAxes(counts: {
  priorityEntities: number;
  totalEntities: number;
  totalRelationships: number;
  incidentMarkers: number;
  totalMarkers: number;
  timelineEvents: number;
  personnelCount: number;
  evidenceCount: number;
  activeCases: number;
  totalCases: number;
}): RadarRiskAxis[] {
  const clamp = (val: number) => Math.max(18, Math.min(100, Math.round(val)));

  const financialScore = clamp(
    counts.totalCases > 0 ? (counts.activeCases / counts.totalCases) * 100 + 25 : 20
  );
  const cyberScore = clamp(
    counts.totalEntities > 0 ? (counts.totalRelationships / counts.totalEntities) * 65 : 20
  );
  const physicalScore = clamp(
    counts.totalMarkers > 0 ? (counts.incidentMarkers / counts.totalMarkers) * 85 + 25 : 20
  );
  const logisticsScore = clamp(counts.timelineEvents * 18 + 22);
  const personnelScore = clamp(counts.personnelCount * 16 + 20);
  const evidenceScore = clamp(
    counts.evidenceCount * 22 + (counts.priorityEntities > 0 ? 20 : 0)
  );

  return [
    {
      axis: 'Cases',
      score: financialScore,
      raw_count: counts.activeCases,
      detail: `${counts.activeCases}/${counts.totalCases} active`,
    },
    {
      axis: 'Graph',
      score: cyberScore,
      raw_count: counts.totalRelationships,
      detail: `${counts.totalRelationships} links`,
    },
    {
      axis: 'Sectors',
      score: physicalScore,
      raw_count: counts.totalMarkers,
      detail: `${counts.incidentMarkers} zones`,
    },
    {
      axis: 'Timeline',
      score: logisticsScore,
      raw_count: counts.timelineEvents,
      detail: `${counts.timelineEvents} events`,
    },
    {
      axis: 'Personnel',
      score: personnelScore,
      raw_count: counts.personnelCount,
      detail: `${counts.personnelCount} profiles`,
    },
    {
      axis: 'Evidence',
      score: evidenceScore,
      raw_count: counts.evidenceCount,
      detail: `${counts.evidenceCount} files`,
    },
  ];
}

