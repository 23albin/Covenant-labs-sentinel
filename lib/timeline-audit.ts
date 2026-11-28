export interface TimelineAuditComparisonRow {
  event_id: string;
  event_title: string;
  case_ref: string | null;
  event_timestamp: string;
  case_created_at: string | null;
  evidence_created_at: string | null;
  delta_from_prev_hours: number | null;
  status: 'Consistent' | 'Flagged';
  flags: string[];
}

export interface TimelineAuditSummary {
  total_events: number;
  consistent_count: number;
  flagged_count: number;
  inconsistencies: {
    severity: 'Warning' | 'Anomaly';
    code: string;
    event_id: string;
    event_title: string;
    detail: string;
  }[];
  comparisons: TimelineAuditComparisonRow[];
}

export interface TimelineAuditInput {
  id: string;
  case_id: string | null;
  case_ref?: string | null;
  case_created_at?: string | null;
  evidence_id: string | null;
  evidence_title?: string | null;
  evidence_created_at?: string | null;
  event_timestamp: string;
  title: string;
}

const GAP_THRESHOLD_HOURS = 72;

export function analyzeTimelineConsistency(
  rawEvents: TimelineAuditInput[]
): TimelineAuditSummary {
  const sorted = [...rawEvents].sort(
    (a, b) => new Date(a.event_timestamp).getTime() - new Date(b.event_timestamp).getTime()
  );

  const inconsistencies: TimelineAuditSummary['inconsistencies'] = [];
  const comparisons: TimelineAuditComparisonRow[] = [];

  const seenTimestampsByCase = new Map<string, string>();
  const lastEventByCase = new Map<string, { timeMs: number; title: string }>();

  for (const ev of sorted) {
    const flags: string[] = [];
    const evMs = new Date(ev.event_timestamp).getTime();
    const caseKey = ev.case_id ?? '__general__';

    if (Number.isNaN(evMs)) {
      flags.push('Invalid Timestamp');
      inconsistencies.push({
        severity: 'Anomaly',
        code: 'INVALID_TIMESTAMP',
        event_id: ev.id,
        event_title: ev.title,
        detail: `Recorded timestamp "${ev.event_timestamp}" could not be parsed.`,
      });
    }

    if (ev.case_created_at) {
      const caseMs = new Date(ev.case_created_at).getTime();
      if (!Number.isNaN(caseMs) && evMs < caseMs) {
        const hrs = Math.round(((caseMs - evMs) / 3600000) * 10) / 10;
        flags.push('Pre-Case Event');
        inconsistencies.push({
          severity: 'Warning',
          code: 'PRE_CASE_TIMESTAMP',
          event_id: ev.id,
          event_title: ev.title,
          detail: `Event timestamp precedes case ${ev.case_ref || ev.case_id} creation by ${hrs}h.`,
        });
      }
    }

    if (ev.evidence_created_at) {
      const evidenceMs = new Date(ev.evidence_created_at).getTime();
      if (!Number.isNaN(evidenceMs) && evMs > evidenceMs) {
        const hrs = Math.round(((evMs - evidenceMs) / 3600000) * 10) / 10;
        flags.push('Post-Ingestion Timestamp');
        inconsistencies.push({
          severity: 'Anomaly',
          code: 'POST_INGESTION_EVIDENCE',
          event_id: ev.id,
          event_title: ev.title,
          detail: `Event is dated ${hrs}h after its supporting evidence "${ev.evidence_title || ev.evidence_id}" was already logged.`,
        });
      }
    }

    const dupKey = `${caseKey}::${ev.event_timestamp}`;
    if (seenTimestampsByCase.has(dupKey)) {
      flags.push('Duplicate Timestamp');
      inconsistencies.push({
        severity: 'Warning',
        code: 'DUPLICATE_TIMESTAMP',
        event_id: ev.id,
        event_title: ev.title,
        detail: `Exact identical timestamp as "${seenTimestampsByCase.get(dupKey)}".`,
      });
    } else {
      seenTimestampsByCase.set(dupKey, ev.title);
    }

    let deltaFromPrevHours: number | null = null;
    const prev = lastEventByCase.get(caseKey);
    if (prev && !Number.isNaN(evMs)) {
      deltaFromPrevHours = Math.round(((evMs - prev.timeMs) / 3600000) * 10) / 10;
      if (deltaFromPrevHours > GAP_THRESHOLD_HOURS) {
        flags.push(`Gap > ${GAP_THRESHOLD_HOURS}h`);
        inconsistencies.push({
          severity: 'Warning',
          code: 'TEMPORAL_GAP',
          event_id: ev.id,
          event_title: ev.title,
          detail: `${deltaFromPrevHours}h gap since prior case event "${prev.title}".`,
        });
      }
    }
    if (!Number.isNaN(evMs)) {
      lastEventByCase.set(caseKey, { timeMs: evMs, title: ev.title });
    }

    comparisons.push({
      event_id: ev.id,
      event_title: ev.title,
      case_ref: ev.case_ref ?? null,
      event_timestamp: ev.event_timestamp,
      case_created_at: ev.case_created_at ?? null,
      evidence_created_at: ev.evidence_created_at ?? null,
      delta_from_prev_hours: deltaFromPrevHours,
      status: flags.length > 0 ? 'Flagged' : 'Consistent',
      flags,
    });
  }

  const flaggedCount = comparisons.filter((c) => c.status === 'Flagged').length;

  return {
    total_events: sorted.length,
    consistent_count: sorted.length - flaggedCount,
    flagged_count: flaggedCount,
    inconsistencies,
    comparisons,
  };
}
