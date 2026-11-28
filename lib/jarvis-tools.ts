import crypto from 'node:crypto';
import { Type, type FunctionDeclaration } from '@google/genai';
import { formatBytes } from '@/lib/analytics';
import { writeAuditLog, SOLO_USER } from '@/lib/auth';
import { probeSentinelCore } from '@/lib/sentinel-bridge';
import { getStore } from '@/lib/store';
import { analyzeTimelineConsistency } from '@/lib/timeline-audit';
import { hasRolePermission } from '@/lib/validation';
import type {
  CaseRecord,
  IndicatorType,
  JarvisPendingAction,
  JarvisToolTrace,
  OperatorRole,
} from '@/types/sentinel';

export interface SecurityPolicyCheck {
  allowed: boolean;
  reason?: string;
}

/**
 * Blocks prohibited actions: arbitrary shell/terminal commands, unrelated file access,
 * evidence tampering/deletion, audit log modification, or destructive DB operations.
 */
export function checkJarvisSecurityPolicy(prompt: string): SecurityPolicyCheck {
  const lower = prompt.toLowerCase();

  const restrictedPatterns: { pattern: RegExp; reason: string }[] = [
    {
      pattern: /\b(run|execute|spawn|eval)\b.*\b(shell|bash|terminal|cmd|powershell|command|subprocess)\b/i,
      reason:
        'Security policy prohibits executing arbitrary shell or terminal commands through JARVIS.',
    },
    {
      pattern: /(\/etc\/passwd|(?:^|\s)\.env\b|\bssh_key\b|\bid_rsa\b|\bprivate key\b|\bsystem32\b)/i,
      reason:
        'Access to host filesystem paths or private system files outside NEXUS SENTINEL datasets is prohibited.',
    },
    {
      pattern: /\b(delete|remove|drop|wipe|alter|tamper|modify|corrupt|overwrite)\b.*\b(evidence|sha-?256|chain[- ]of[- ]custody|hash)\b/i,
      reason:
        'Evidence records and integrity digests are immutable to JARVIS. Evidence cannot be modified or deleted by the assistant.',
    },
    {
      pattern: /\b(delete|clear|wipe|edit|alter|modify|purge)\b.*\b(audit|activity)[- ]?(log|history|logs|events)\b/i,
      reason:
        'Audit history is append-only for accountability. JARVIS is not permitted to modify or delete audit logs.',
    },
    {
      pattern: /\b(drop table|truncate|wipe database|destroy database|bypass permissions|bypass auth)\b/i,
      reason:
        'Destructive storage operations and permission bypass requests are strictly blocked.',
    },
  ];

  for (const rule of restrictedPatterns) {
    if (rule.pattern.test(lower)) {
      return { allowed: false, reason: rule.reason };
    }
  }

  return { allowed: true };
}

export function resolveCaseRecord(caseRefOrId?: string): {
  caseRecord: CaseRecord | null;
  aliasMatched?: string;
} {
  const store = getStore();
  const raw = (caseRefOrId ?? '').trim();
  if (!raw) return { caseRecord: null };

  const upper = raw.toUpperCase();
  const direct = store.cases.find(
    (c) => c.id === raw || c.case_ref.toUpperCase() === upper
  );
  if (direct) return { caseRecord: direct };

  // Support CC-2026-NNN alias lookup onto seeded NX-2026-NNN records while transparently reporting actual ref
  if (upper.startsWith('CC-')) {
    const nxAlias = `NX-${upper.slice(3)}`;
    const aliased = store.cases.find((c) => c.case_ref.toUpperCase() === nxAlias);
    if (aliased) {
      return {
        caseRecord: aliased,
        aliasMatched: `Requested reference "${upper}" resolved to stored case "${aliased.case_ref}".`,
      };
    }
  }

  const partial = store.cases.find(
    (c) =>
      c.title.toLowerCase().includes(raw.toLowerCase()) ||
      c.case_ref.toUpperCase().includes(upper)
  );
  return { caseRecord: partial ?? null };
}

export function toolFindCases(args: { status?: string; query?: string }) {
  const store = getStore();
  const statusFilter = (args.status ?? '').trim().toLowerCase();
  const q = (args.query ?? '').trim().toLowerCase();

  const openStatuses = new Set(['open', 'active', 'under review']);
  const openCount = store.cases.filter((c) => openStatuses.has(c.status.toLowerCase())).length;
  const closedCount = store.cases.filter((c) => c.status.toLowerCase() === 'closed').length;

  const filtered = store.cases.filter((c) => {
    if (statusFilter === 'open_all') {
      if (!openStatuses.has(c.status.toLowerCase())) return false;
    } else if (statusFilter && c.status.toLowerCase() !== statusFilter) {
      return false;
    }
    if (q) {
      const hay = `${c.case_ref} ${c.title} ${c.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const enriched = filtered.map((c) => {
    const notes = store.caseNotes.filter((n) => n.case_id === c.id);
    const evidence = store.evidence.filter((e) => e.case_id === c.id);
    const timeline = store.timelineEvents.filter((t) => t.case_id === c.id);
    const indicators = store.indicators.filter((i) => i.case_id === c.id);
    const missing: string[] = [];
    if (notes.length === 0) missing.push('No investigation notes recorded');
    if (evidence.length === 0) missing.push('No evidence artifacts attached');
    if (timeline.length === 0) missing.push('No timeline events logged');
    if (indicators.length === 0) missing.push('No registered indicators linked');
    return {
      id: c.id,
      case_ref: c.case_ref,
      title: c.title,
      status: c.status,
      priority: c.priority,
      description: c.description,
      created_at: c.created_at,
      counts: {
        notes: notes.length,
        evidence: evidence.length,
        timeline: timeline.length,
        indicators: indicators.length,
      },
      missing_information: missing,
    };
  });

  return {
    total_cases: store.cases.length,
    open_or_active_count: openCount,
    closed_count: closedCount,
    matching_cases: enriched,
  };
}

export function toolSummariseCase(args: { case_ref_or_id: string }) {
  const store = getStore();
  const { caseRecord, aliasMatched } = resolveCaseRecord(args.case_ref_or_id);
  if (!caseRecord) {
    return {
      found: false,
      error: `No case matched "${args.case_ref_or_id}". Available case refs: ${store.cases
        .map((c) => c.case_ref)
        .join(', ')}.`,
    };
  }

  const notes = store.caseNotes.filter((n) => n.case_id === caseRecord.id);
  const entities = store.entities.filter((e) => e.case_id === caseRecord.id);
  const relationships = store.relationships.filter((r) => r.case_id === caseRecord.id);
  const evidence = store.evidence.filter((e) => e.case_id === caseRecord.id);
  const timeline = store.timelineEvents
    .filter((t) => t.case_id === caseRecord.id)
    .sort((a, b) => a.event_timestamp.localeCompare(b.event_timestamp));
  const indicators = store.indicators.filter((i) => i.case_id === caseRecord.id);
  const reports = store.reports.filter((r) => r.case_id === caseRecord.id);

  const missing: string[] = [];
  if (notes.length === 0) missing.push('Investigation notes');
  if (evidence.length === 0) missing.push('Evidence artifacts');
  if (timeline.length === 0) missing.push('Timeline events');
  if (indicators.length === 0) missing.push('Registered indicators');
  if (reports.length === 0) missing.push('Intelligence report');

  return {
    found: true,
    alias_note: aliasMatched ?? null,
    case: caseRecord,
    notes,
    entities: entities.map((e) => ({ id: e.id, name: e.name, type: e.entity_type, risk_tier: e.risk_tier })),
    relationship_count: relationships.length,
    evidence: evidence.map((ev) => ({
      id: ev.id,
      title: ev.title,
      file_name: ev.file_name,
      sha256_hash: ev.sha256_hash,
      integrity_status: ev.integrity_status,
      version: ev.version,
      last_verified_at: ev.last_verified_at,
    })),
    indicators,
    timeline,
    reports: reports.map((r) => ({ id: r.id, report_ref: r.report_ref, title: r.title, created_at: r.created_at })),
    missing_information: missing,
  };
}

export function toolFindEvidence(args: { case_ref_or_id?: string; integrity_status?: string }) {
  const store = getStore();
  const caseLookup = args.case_ref_or_id ? resolveCaseRecord(args.case_ref_or_id).caseRecord : null;
  const statusFilter = (args.integrity_status ?? '').trim().toLowerCase();
  const caseMap = new Map(store.cases.map((c) => [c.id, c.case_ref]));

  const records = store.evidence.filter((ev) => {
    if (caseLookup && ev.case_id !== caseLookup.id) return false;
    if (statusFilter && ev.integrity_status.toLowerCase() !== statusFilter) return false;
    return true;
  });

  const verifiedCount = store.evidence.filter((e) => e.integrity_status === 'Verified').length;
  const unverifiedOrMismatch = store.evidence.filter((e) => e.integrity_status !== 'Verified');

  return {
    total_evidence: store.evidence.length,
    verified_count: verifiedCount,
    attention_required_count: unverifiedOrMismatch.length,
    items: records.map((ev) => ({
      id: ev.id,
      title: ev.title,
      case_ref: ev.case_id ? caseMap.get(ev.case_id) ?? null : null,
      file_name: ev.file_name,
      file_size: ev.file_size,
      sha256_hash: ev.sha256_hash,
      integrity_status: ev.integrity_status,
      buffer_present_in_memory: store.evidenceBuffers.has(ev.id),
      version: ev.version,
      last_verified_at: ev.last_verified_at,
      chain_of_custody_versions: store.evidenceVersions
        .filter((v) => v.evidence_id === ev.id)
        .sort((a, b) => b.version - a.version),
    })),
  };
}

export function toolAnalyzeTimeline(args: { case_ref_or_id?: string }) {
  const store = getStore();
  const caseLookup = args.case_ref_or_id ? resolveCaseRecord(args.case_ref_or_id).caseRecord : null;
  const caseMap = new Map(store.cases.map((c) => [c.id, c]));
  const evidenceMap = new Map(store.evidence.map((e) => [e.id, e]));

  const filtered = store.timelineEvents
    .filter((t) => !caseLookup || t.case_id === caseLookup.id)
    .sort((a, b) => a.event_timestamp.localeCompare(b.event_timestamp))
    .map((t) => {
      const c = t.case_id ? caseMap.get(t.case_id) : undefined;
      const ev = t.evidence_id ? evidenceMap.get(t.evidence_id) : undefined;
      return {
        ...t,
        case_ref: c?.case_ref ?? null,
        case_created_at: c?.created_at ?? null,
        evidence_title: ev?.title ?? null,
        evidence_created_at: ev?.created_at ?? null,
      };
    });

  const audit = analyzeTimelineConsistency(filtered);
  return {
    case_filter: caseLookup?.case_ref ?? 'ALL',
    event_count: filtered.length,
    events: filtered,
    consistency_audit: audit,
  };
}

export function toolSearchIndicators(args: {
  case_ref_or_id?: string;
  indicator_type?: string;
  query?: string;
}) {
  const store = getStore();
  const caseLookup = args.case_ref_or_id ? resolveCaseRecord(args.case_ref_or_id).caseRecord : null;
  const typeFilter = (args.indicator_type ?? '').trim().toLowerCase();
  const q = (args.query ?? '').trim().toLowerCase();

  const matches = store.indicators.filter((ind) => {
    if (caseLookup && ind.case_id !== caseLookup.id) return false;
    if (typeFilter) {
      const normalizedType = ind.indicator_type.toLowerCase();
      if (typeFilter === 'ip' || typeFilter === 'ipv4') {
        if (normalizedType !== 'ipv4') return false;
      } else if (normalizedType !== typeFilter) {
        return false;
      }
    }
    if (q) {
      const hay = `${ind.indicator_ref} ${ind.indicator_type} ${ind.value} ${ind.description} ${ind.case_ref ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const groupedByType: Record<string, number> = {};
  for (const ind of matches) {
    groupedByType[ind.indicator_type] = (groupedByType[ind.indicator_type] ?? 0) + 1;
  }

  return {
    total_matching: matches.length,
    grouped_by_type: groupedByType,
    indicators: matches,
  };
}

export function toolPrepareReportSummary(args: { case_ref_or_id?: string }) {
  const store = getStore();
  const resolved = args.case_ref_or_id
    ? resolveCaseRecord(args.case_ref_or_id).caseRecord
    : store.cases[0] ?? null;

  if (!resolved) {
    return { found: false, error: 'No matching case available for report synthesis.' };
  }

  const evidence = store.evidence.filter((e) => e.case_id === resolved.id);
  const indicators = store.indicators.filter((i) => i.case_id === resolved.id);
  const timeline = store.timelineEvents
    .filter((t) => t.case_id === resolved.id)
    .sort((a, b) => a.event_timestamp.localeCompare(b.event_timestamp));
  const existingReports = store.reports.filter((r) => r.case_id === resolved.id);
  const notes = store.caseNotes.filter((n) => n.case_id === resolved.id);

  return {
    found: true,
    case_ref: resolved.case_ref,
    case_title: resolved.title,
    case_status: resolved.status,
    case_priority: resolved.priority,
    existing_reports: existingReports.map((r) => ({
      report_ref: r.report_ref,
      title: r.title,
      analyst_observations: r.analyst_observations,
      source_references: r.source_references,
      uncertainty_limitations: r.uncertainty_limitations,
      created_at: r.created_at,
    })),
    supporting_evidence: evidence.map((e) => ({
      id: e.id,
      title: e.title,
      file_name: e.file_name,
      sha256_hash: e.sha256_hash,
      integrity_status: e.integrity_status,
    })),
    supporting_indicators: indicators,
    supporting_timeline: timeline,
    case_notes: notes,
  };
}

export async function toolGetSystemTelemetry(role: OperatorRole, includeAudit = true) {
  const store = getStore();
  const cpp = await probeSentinelCore();
  let totalBufferBytes = 0;
  for (const buf of store.evidenceBuffers.values()) {
    totalBufferBytes += buf.byteLength;
  }
  for (const photo of store.personnelPhotos.values()) {
    totalBufferBytes += photo.buffer.byteLength;
  }

  const canAudit = hasRolePermission(role, 'audit');
  const recentAudit = includeAudit && canAudit ? store.auditLogs.slice(0, 8) : [];

  return {
    application_name: 'COVENANT-CYBER // NEXUS SENTINEL',
    application_version: '0.1.0',
    database_status: 'No Database (In-Memory Single-User Runtime)',
    storage_usage: {
      evidence_and_portrait_buffers: formatBytes(totalBufferBytes),
      evidence_buffer_count: store.evidenceBuffers.size,
      portrait_buffer_count: store.personnelPhotos.size,
      process_rss: formatBytes(process.memoryUsage().rss),
    },
    backup_status:
      'No persistent backup exists — the workspace operates strictly in ephemeral in-memory RAM with zero disk database files.',
    cpp_core: cpp,
    audit_access_granted: canAudit,
    recent_audit_events: recentAudit,
  };
}

export function stageConfirmedAction(params: {
  action_type: 'add_case_note' | 'create_draft_report';
  case_ref_or_id: string;
  title: string;
  content: string;
  role: OperatorRole;
}): { pending_action?: JarvisPendingAction; error?: string } {
  if (!hasRolePermission(params.role, 'write')) {
    return { error: 'Insufficient operator permissions to stage write actions.' };
  }

  const { caseRecord } = resolveCaseRecord(params.case_ref_or_id);
  if (!caseRecord) {
    return { error: `Cannot stage action: case "${params.case_ref_or_id}" not found.` };
  }

  const id = crypto.randomUUID();
  const pending: JarvisPendingAction = {
    id,
    action_type: params.action_type,
    title: params.title.trim().slice(0, 140),
    description:
      params.action_type === 'add_case_note'
        ? `Append analytical note to case ${caseRecord.case_ref}`
        : `Create intelligence report draft under case ${caseRecord.case_ref}`,
    case_id: caseRecord.id,
    case_ref: caseRecord.case_ref,
    payload: {
      title: params.title.trim().slice(0, 140),
      content: params.content.trim().slice(0, 2000),
    },
    status: 'pending',
  };

  getStore().jarvisPendingActions.set(id, pending);
  return { pending_action: pending };
}

export function executeConfirmedJarvisAction(params: {
  action_id: string;
  approved: boolean;
  role: OperatorRole;
}): {
  ok: boolean;
  message: string;
  action?: JarvisPendingAction;
  statusCode?: number;
} {
  const store = getStore();
  const action = store.jarvisPendingActions.get(params.action_id);
  if (!action) {
    return { ok: false, message: 'Pending action not found or already resolved.', statusCode: 404 };
  }
  if (action.status !== 'pending') {
    return {
      ok: false,
      message: `Action has already been ${action.status}.`,
      action,
      statusCode: 400,
    };
  }

  if (!params.approved) {
    action.status = 'cancelled';
    for (const msg of store.jarvisHistory) {
      if (msg.pending_action?.id === action.id) {
        msg.pending_action.status = 'cancelled';
      }
    }
    writeAuditLog({
      operator: SOLO_USER,
      action: 'JARVIS_ACTION_CANCELLED',
      resource_type: 'JARVIS',
      resource_id: action.id,
      details: `Operator cancelled JARVIS staged action "${action.title}" for ${action.case_ref}`,
    });
    return { ok: true, message: `Cancelled proposed action for ${action.case_ref}.`, action };
  }

  if (!hasRolePermission(params.role, 'write')) {
    return {
      ok: false,
      message: 'Permission denied: operator role cannot commit workspace changes.',
      statusCode: 403,
    };
  }

  const now = new Date().toISOString();

  if (action.action_type === 'add_case_note') {
    const noteId = crypto.randomUUID();
    store.caseNotes.unshift({
      id: noteId,
      case_id: action.case_id,
      author_id: SOLO_USER.id,
      author_name: 'JARVIS (Operator Confirmed)',
      content: action.payload.content,
      created_at: now,
    });
    action.status = 'confirmed';
    for (const msg of store.jarvisHistory) {
      if (msg.pending_action?.id === action.id) {
        msg.pending_action.status = 'confirmed';
      }
    }
    writeAuditLog({
      operator: SOLO_USER,
      action: 'JARVIS_CASE_NOTE_COMMITTED',
      resource_type: 'CASE',
      resource_id: action.case_id,
      details: `Operator approved JARVIS note on ${action.case_ref}`,
    });
    return {
      ok: true,
      message: `Confirmed. Investigation note recorded under case ${action.case_ref}.`,
      action,
    };
  }

  // create_draft_report
  const reportId = crypto.randomUUID();
  const reportRef = `IR-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
  const caseEvidence = store.evidence
    .filter((e) => e.case_id === action.case_id)
    .map((e) => e.id);

  store.reports.unshift({
    id: reportId,
    case_id: action.case_id,
    report_ref: reportRef,
    title: action.payload.title || `${action.case_ref} Analytical Draft`,
    analyst_observations: action.payload.content,
    source_references: `Linked Evidence IDs: ${caseEvidence.join(', ') || 'None recorded'}`,
    uncertainty_limitations:
      'Draft compiled with JARVIS using currently stored fictional training records. Operator verification required prior to formal issuance.',
    attached_evidence_ids_json: JSON.stringify(caseEvidence),
    attached_evidence_ids: caseEvidence,
    generated_by: 'JARVIS (Operator Confirmed)',
    created_at: now,
  });

  action.status = 'confirmed';
  for (const msg of store.jarvisHistory) {
    if (msg.pending_action?.id === action.id) {
      msg.pending_action.status = 'confirmed';
    }
  }

  writeAuditLog({
    operator: SOLO_USER,
    action: 'JARVIS_DRAFT_REPORT_CREATED',
    resource_type: 'REPORT',
    resource_id: reportId,
    details: `Operator approved JARVIS draft report ${reportRef} for ${action.case_ref}`,
  });

  return {
    ok: true,
    message: `Confirmed. Draft intelligence report ${reportRef} is now saved under ${action.case_ref} and ready for review.`,
    action,
  };
}

export const JARVIS_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'find_cases',
    description:
      'Search and count NEXUS SENTINEL cases by status or keyword, and identify missing notes/evidence/timeline items.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          description: 'Optional status filter: open_all, Open, Active, Under Review, or Closed.',
        },
        query: {
          type: Type.STRING,
          description: 'Optional text or case ref query.',
        },
      },
    },
  },
  {
    name: 'summarise_case',
    description:
      'Retrieve full details, notes, linked entities, evidence SHA-256 records, indicators, timeline, and missing fields for a specific case reference (e.g. NX-2026-001 or CC-2026-001).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        case_ref_or_id: {
          type: Type.STRING,
          description: 'The case reference or UUID to inspect.',
        },
      },
      required: ['case_ref_or_id'],
    },
  },
  {
    name: 'inspect_evidence',
    description:
      'Retrieve registered digital evidence records, SHA-256 verification status, chain-of-custody versions, and identify missing/unverified artifacts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        case_ref_or_id: {
          type: Type.STRING,
          description: 'Optional case reference filter.',
        },
        integrity_status: {
          type: Type.STRING,
          description: 'Optional status filter: Verified, Mismatch, or Pending.',
        },
      },
    },
  },
  {
    name: 'analyze_timeline',
    description:
      'Organize timeline events chronologically and detect temporal gaps, pre-case timestamps, or inconsistencies.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        case_ref_or_id: {
          type: Type.STRING,
          description: 'Optional case reference filter.',
        },
      },
    },
  },
  {
    name: 'search_indicators',
    description:
      'Search registered technical indicators (IPv4, Domain, SHA-256, Email), group them by type, and list their case associations.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        case_ref_or_id: {
          type: Type.STRING,
          description: 'Optional case reference filter.',
        },
        indicator_type: {
          type: Type.STRING,
          description: 'Optional type filter: IPv4, Domain, SHA-256, Email, Account.',
        },
        query: {
          type: Type.STRING,
          description: 'Optional substring query.',
        },
      },
    },
  },
  {
    name: 'prepare_report_summary',
    description:
      'Retrieve existing reports and verified case facts/evidence/indicators needed to explain or draft an intelligence report.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        case_ref_or_id: {
          type: Type.STRING,
          description: 'Case reference to synthesize.',
        },
      },
    },
  },
  {
    name: 'get_system_telemetry',
    description:
      'Retrieve application version, storage mode/usage, backup status, C++20 core health, and recent audit/activity events.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        include_audit: {
          type: Type.BOOLEAN,
          description: 'Whether to include recent audit log events.',
        },
      },
    },
  },
  {
    name: 'stage_case_write_action',
    description:
      'Stage a consequential write action (adding a case note or saving a draft intelligence report) that REQUIRES explicit operator confirmation before execution.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action_type: {
          type: Type.STRING,
          description: 'Either add_case_note or create_draft_report.',
        },
        case_ref_or_id: {
          type: Type.STRING,
          description: 'Target case reference.',
        },
        title: {
          type: Type.STRING,
          description: 'Short title for the staged note or draft report.',
        },
        content: {
          type: Type.STRING,
          description: 'Grounded text body based strictly on inspected records.',
        },
      },
      required: ['action_type', 'case_ref_or_id', 'title', 'content'],
    },
  },
];

export async function executeJarvisTool(
  name: string,
  rawArgs: Record<string, unknown>,
  role: OperatorRole
): Promise<{
  result: unknown;
  trace: JarvisToolTrace;
  citations: string[];
  pendingAction?: JarvisPendingAction;
}> {
  switch (name) {
    case 'find_cases': {
      const res = toolFindCases({
        status: typeof rawArgs.status === 'string' ? rawArgs.status : undefined,
        query: typeof rawArgs.query === 'string' ? rawArgs.query : undefined,
      });
      return {
        result: res,
        trace: {
          tool: 'find_cases',
          summary: `Inspected ${res.matching_cases.length} case(s) (${res.open_or_active_count} open/active, ${res.closed_count} closed)`,
          record_count: res.matching_cases.length,
        },
        citations: res.matching_cases.map((c) => c.case_ref),
      };
    }
    case 'summarise_case': {
      const res = toolSummariseCase({
        case_ref_or_id: String(rawArgs.case_ref_or_id ?? ''),
      });
      return {
        result: res,
        trace: {
          tool: 'summarise_case',
          summary: res.found
            ? `Summarised ${res.case?.case_ref} (${res.evidence?.length ?? 0} evidence, ${res.indicators?.length ?? 0} indicators)`
            : 'Case lookup returned no match',
          record_count: res.found ? 1 : 0,
        },
        citations: res.found && res.case ? [res.case.case_ref] : [],
      };
    }
    case 'inspect_evidence': {
      const res = toolFindEvidence({
        case_ref_or_id:
          typeof rawArgs.case_ref_or_id === 'string' ? rawArgs.case_ref_or_id : undefined,
        integrity_status:
          typeof rawArgs.integrity_status === 'string' ? rawArgs.integrity_status : undefined,
      });
      return {
        result: res,
        trace: {
          tool: 'inspect_evidence',
          summary: `Checked ${res.items.length} evidence artifact(s) (${res.verified_count}/${res.total_evidence} verified)`,
          record_count: res.items.length,
        },
        citations: res.items.map((i) => i.file_name),
      };
    }
    case 'analyze_timeline': {
      const res = toolAnalyzeTimeline({
        case_ref_or_id:
          typeof rawArgs.case_ref_or_id === 'string' ? rawArgs.case_ref_or_id : undefined,
      });
      return {
        result: res,
        trace: {
          tool: 'analyze_timeline',
          summary: `Ordered ${res.event_count} timeline event(s); ${res.consistency_audit.flagged_count} consistency flag(s)`,
          record_count: res.event_count,
        },
        citations: res.events
          .map((e) => e.case_ref)
          .filter((x): x is string => Boolean(x)),
      };
    }
    case 'search_indicators': {
      const rawType = typeof rawArgs.indicator_type === 'string' ? rawArgs.indicator_type : undefined;
      const res = toolSearchIndicators({
        case_ref_or_id:
          typeof rawArgs.case_ref_or_id === 'string' ? rawArgs.case_ref_or_id : undefined,
        indicator_type: rawType as IndicatorType | undefined,
        query: typeof rawArgs.query === 'string' ? rawArgs.query : undefined,
      });
      return {
        result: res,
        trace: {
          tool: 'search_indicators',
          summary: `Matched ${res.total_matching} registered indicator(s)`,
          record_count: res.total_matching,
        },
        citations: res.indicators.map((i) => `${i.indicator_ref}:${i.value}`),
      };
    }
    case 'prepare_report_summary': {
      const res = toolPrepareReportSummary({
        case_ref_or_id:
          typeof rawArgs.case_ref_or_id === 'string' ? rawArgs.case_ref_or_id : undefined,
      });
      return {
        result: res,
        trace: {
          tool: 'prepare_report_summary',
          summary: res.found
            ? `Compiled facts for ${res.case_ref} (${res.supporting_evidence?.length ?? 0} evidence, ${res.existing_reports?.length ?? 0} existing reports)`
            : 'No target case found for report synthesis',
          record_count: res.found ? 1 : 0,
        },
        citations: res.found && res.case_ref ? [res.case_ref] : [],
      };
    }
    case 'get_system_telemetry': {
      const res = await toolGetSystemTelemetry(
        role,
        typeof rawArgs.include_audit === 'boolean' ? rawArgs.include_audit : true
      );
      return {
        result: res,
        trace: {
          tool: 'get_system_telemetry',
          summary: `Inspected system telemetry, storage (${res.storage_usage.evidence_and_portrait_buffers}), backup status, and ${res.recent_audit_events.length} audit event(s)`,
          record_count: res.recent_audit_events.length,
        },
        citations: ['SYSTEM_TELEMETRY'],
      };
    }
    case 'stage_case_write_action': {
      const actionType =
        rawArgs.action_type === 'create_draft_report' ? 'create_draft_report' : 'add_case_note';
      const staged = stageConfirmedAction({
        action_type: actionType,
        case_ref_or_id: String(rawArgs.case_ref_or_id ?? 'NX-2026-001'),
        title: String(rawArgs.title ?? 'JARVIS Analytical Entry'),
        content: String(rawArgs.content ?? ''),
        role,
      });
      if (staged.error || !staged.pending_action) {
        return {
          result: { staged: false, error: staged.error },
          trace: { tool: 'stage_case_write_action', summary: staged.error ?? 'Failed to stage' },
          citations: [],
        };
      }
      return {
        result: {
          staged: true,
          awaiting_operator_confirmation: true,
          pending_action: staged.pending_action,
        },
        trace: {
          tool: 'stage_case_write_action',
          summary: `Staged confirmation prompt for ${staged.pending_action.action_type} on ${staged.pending_action.case_ref}`,
          record_count: 1,
        },
        citations: [staged.pending_action.case_ref],
        pendingAction: staged.pending_action,
      };
    }
    default:
      return {
        result: { error: `Unknown or unpermitted tool "${name}".` },
        trace: { tool: name, summary: 'Blocked unpermitted tool invocation' },
        citations: [],
      };
  }
}
