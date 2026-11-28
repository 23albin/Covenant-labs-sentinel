import {
  checkJarvisSecurityPolicy,
  stageConfirmedAction,
  toolAnalyzeTimeline,
  toolFindCases,
  toolFindEvidence,
  toolGetSystemTelemetry,
  toolPrepareReportSummary,
  toolSearchIndicators,
  toolSummariseCase,
} from '@/lib/jarvis-tools';
import { getStore } from '@/lib/store';
import type {
  JarvisPendingAction,
  JarvisToolTrace,
  OperatorRole,
} from '@/types/sentinel';

export interface OfflineJarvisResponse {
  content: string;
  tool_traces: JarvisToolTrace[];
  citations: string[];
  pending_action?: JarvisPendingAction;
  error?: boolean;
}

function extractCaseRef(text: string): string | null {
  const match = text.match(/\b([A-Z]{2,8}-\d{4}-\d{2,6})\b/i);
  return match ? match[1].toUpperCase() : null;
}

export async function handleOfflineJarvisQuery(
  rawMessage: string,
  role: OperatorRole,
  reasonPrefix?: string
): Promise<OfflineJarvisResponse> {
  const msg = rawMessage.trim();
  const lower = msg.toLowerCase();

  const policy = checkJarvisSecurityPolicy(msg);
  if (!policy.allowed) {
    return {
      content: `Request declined under NEXUS SENTINEL security policy: ${policy.reason}`,
      tool_traces: [{ tool: 'security_boundary', summary: 'Blocked restricted request' }],
      citations: ['SECURITY_POLICY'],
      error: false,
    };
  }

  const modeNotice = reasonPrefix
    ? `[Offline Local Mode — ${reasonPrefix}]\n\n`
    : `[Offline Local Mode]\n\n`;

  // 1. Greeting
  if (
    /^(hi|hello|hey|good\s+(morning|afternoon|evening|day)|jarvis\b)[\s,.!?]*$/i.test(msg) ||
    (lower.includes('good morning') && msg.length < 40)
  ) {
    const telemetry = await toolGetSystemTelemetry(role, false);
    const cases = toolFindCases({});
    return {
      content: `${modeNotice}Good day, operator. JARVIS is operating in local analytical mode. NEXUS SENTINEL reports ${cases.open_or_active_count} active/open case(s), ${cases.closed_count} closed case(s), and C++20 Core status: ${telemetry.cpp_core.available ? 'Nominal' : 'Degraded'}. How may I assist you?`,
      tool_traces: [{ tool: 'get_system_telemetry', summary: 'Checked system & case summary' }],
      citations: ['COVENANT-CYBER'],
    };
  }

  // 2. SHA-256 explanation
  if (lower.includes('sha-256') || lower.includes('sha256') || lower.includes('what is a hash')) {
    return {
      content: `${modeNotice}SHA-256 (Secure Hash Algorithm 256-bit) produces a deterministic 64-character hexadecimal digest from an artifact's exact byte stream. In NEXUS SENTINEL, verifying a SHA-256 digest confirms bit-level consistency against the recorded intake hash — any single-bit alteration changes the entire digest. Confirmed distinction: SHA-256 verifies file integrity, not source authenticity or legal chain of custody on its own.`,
      tool_traces: [{ tool: 'knowledge_reference', summary: 'Explained SHA-256 verification semantics' }],
      citations: ['EVIDENCE_LAB'],
    };
  }

  // 3. Staged write action: add note or create draft report
  if (
    (lower.includes('add') || lower.includes('save') || lower.includes('create') || lower.includes('log')) &&
    (lower.includes('note') || lower.includes('draft report'))
  ) {
    const ref = extractCaseRef(msg) || getStore().cases[0]?.case_ref || '';
    const isReport = lower.includes('report');
    if (!ref) {
      return {
        content: `${modeNotice}No cases exist in NEXUS SENTINEL yet. Create a case first before preparing a draft report or adding a note.`,
        tool_traces: [{ tool: 'find_cases', summary: '0 cases recorded' }],
        citations: [],
      };
    }
    const summaryData = toolPrepareReportSummary({ case_ref_or_id: ref });
    if (!summaryData.found || !summaryData.case_ref) {
      return {
        content: `${modeNotice}I could not locate case "${ref}" to prepare a staged write action.`,
        tool_traces: [{ tool: 'prepare_report_summary', summary: 'Case not found' }],
        citations: [],
      };
    }

    const bodyText = isReport
      ? `Prepared findings for ${summaryData.case_ref} (${summaryData.case_title}): ${summaryData.supporting_evidence.length} evidence artifact(s), ${summaryData.supporting_indicators.length} indicator(s), and ${summaryData.supporting_timeline.length} timeline event(s) documented in current memory state.`
      : msg;

    const staged = stageConfirmedAction({
      action_type: isReport ? 'create_draft_report' : 'add_case_note',
      case_ref_or_id: summaryData.case_ref,
      title: isReport
        ? `${summaryData.case_ref} Draft Forensic Summary`
        : `JARVIS Note (${summaryData.case_ref})`,
      content: bodyText,
      role,
    });

    if (staged.error || !staged.pending_action) {
      return {
        content: `${modeNotice}${staged.error ?? 'Unable to stage action.'}`,
        tool_traces: [{ tool: 'stage_case_write_action', summary: 'Staged action rejected' }],
        citations: [summaryData.case_ref],
      };
    }

    return {
      content: `${modeNotice}Understood. Modifying case records requires operator confirmation. Review the proposed ${isReport ? 'draft intelligence report' : 'investigation note'} for ${summaryData.case_ref} below and confirm if you wish to commit it.`,
      tool_traces: [
        {
          tool: 'stage_case_write_action',
          summary: `Staged ${staged.pending_action.action_type} awaiting confirmation`,
          record_count: 1,
        },
      ],
      citations: [summaryData.case_ref],
      pending_action: staged.pending_action,
    };
  }

  // 4. Draft forensic report (read-only preview)
  if (lower.includes('report')) {
    const ref = extractCaseRef(msg) || getStore().cases[0]?.case_ref || '';
    if (!ref) {
      return {
        content: `${modeNotice}No cases are currently recorded in NEXUS SENTINEL to compile a report from.`,
        tool_traces: [{ tool: 'find_cases', summary: '0 cases recorded' }],
        citations: [],
      };
    }
    const data = toolPrepareReportSummary({ case_ref_or_id: ref });
    if (!data.found || !data.case_ref) {
      return {
        content: `${modeNotice}${data.error}`,
        tool_traces: [{ tool: 'prepare_report_summary', summary: 'No matching case' }],
        citations: [],
      };
    }
    const evList =
      data.supporting_evidence.length > 0
        ? data.supporting_evidence
            .map((e) => `- ${e.file_name} (${e.integrity_status}, SHA-256: ${e.sha256_hash.slice(0, 16)}...)`)
            .join('\n')
        : '- None attached';
    const indList =
      data.supporting_indicators.length > 0
        ? data.supporting_indicators
            .map((i) => `- [${i.indicator_ref}] ${i.indicator_type}: ${i.value} (${i.confidence})`)
            .join('\n')
        : '- None registered';

    return {
      content: `${modeNotice}Draft Forensic Report Synthesis for ${data.case_ref} — ${data.case_title}\n\n1. Confirmed Case Status: ${data.case_status} | Priority: ${data.case_priority}\n2. Existing Reports Logged: ${data.existing_reports.length}${
        data.existing_reports[0] ? ` (Latest: ${data.existing_reports[0].report_ref})` : ''
      }\n3. Attached Evidence References (${data.supporting_evidence.length}):\n${evList}\n4. Linked Indicators (${data.supporting_indicators.length}):\n${indList}\n5. Uncertainty & Limitations: All records represent fictional educational training scenarios. Ask me to "save a draft report for ${data.case_ref}" if you would like to commit a new draft after confirmation.`,
      tool_traces: [
        {
          tool: 'prepare_report_summary',
          summary: `Compiled case evidence and indicators for ${data.case_ref}`,
          record_count: data.supporting_evidence.length + data.supporting_indicators.length,
        },
      ],
      citations: [data.case_ref, ...data.existing_reports.map((r) => r.report_ref)],
    };
  }

  // 5. Case summary by ID/ref
  const caseRef = extractCaseRef(msg);
  if (
    caseRef &&
    (lower.includes('summari') || lower.includes('case') || lower.includes('detail') || lower.includes('missing'))
  ) {
    const res = toolSummariseCase({ case_ref_or_id: caseRef });
    if (!res.found || !res.case) {
      return {
        content: `${modeNotice}${res.error}`,
        tool_traces: [{ tool: 'summarise_case', summary: 'Case not found' }],
        citations: [],
      };
    }
    const aliasLine = res.alias_note ? `Note: ${res.alias_note}\n` : '';
    const missingLine =
      res.missing_information.length > 0
        ? `Missing / Unpopulated Records: ${res.missing_information.join(', ')}.`
        : 'All primary dossier sections are populated.';
    return {
      content: `${modeNotice}${aliasLine}Case Summary — ${res.case.case_ref}: ${res.case.title}\nStatus: ${res.case.status} | Priority: ${res.case.priority}\nScope: ${res.case.description}\nConfirmed Records: ${res.entities.length} entities, ${res.evidence.length} evidence item(s), ${res.indicators.length} indicator(s), ${res.timeline.length} timeline event(s), ${res.notes.length} note(s).\n${missingLine}`,
      tool_traces: [
        {
          tool: 'summarise_case',
          summary: `Inspected ${res.case.case_ref}`,
          record_count: 1,
        },
      ],
      citations: [res.case.case_ref],
    };
  }

  // 6. Open/closed cases & list cases
  if (lower.includes('case')) {
    const statusFilter = lower.includes('closed')
      ? 'closed'
      : lower.includes('open') || lower.includes('active')
      ? 'open_all'
      : undefined;
    const res = toolFindCases({ status: statusFilter });
    const lines = res.matching_cases
      .map(
        (c) =>
          `- ${c.case_ref} (${c.status}, ${c.priority}): ${c.title} — [${c.counts.evidence} evidence, ${c.counts.indicators} indicators]`
      )
      .join('\n');
    return {
      content: `${modeNotice}Understood. NEXUS SENTINEL currently tracks ${res.total_cases} total cases (${res.open_or_active_count} open/active, ${res.closed_count} closed). Matching records (${res.matching_cases.length}):\n${lines}`,
      tool_traces: [
        {
          tool: 'find_cases',
          summary: `Listed ${res.matching_cases.length} case(s)`,
          record_count: res.matching_cases.length,
        },
      ],
      citations: res.matching_cases.map((c) => c.case_ref),
    };
  }

  // 7. Evidence integrity / verification
  if (lower.includes('evidence') || lower.includes('integrity') || lower.includes('verif') || lower.includes('custody')) {
    const res = toolFindEvidence({ case_ref_or_id: caseRef ?? undefined });
    const lines = res.items
      .map(
        (ev) =>
          `- ${ev.file_name} (${ev.case_ref ?? 'Unassigned'}): ${ev.integrity_status} | v${ev.version} | SHA-256 ${ev.sha256_hash.slice(0, 16)}...`
      )
      .join('\n');
    const summaryLine =
      res.total_evidence === 0
        ? 'No digital evidence items are currently registered in NEXUS SENTINEL.'
        : res.attention_required_count > 0
        ? `Evidence integrity check complete. ${res.verified_count} of ${res.total_evidence} item(s) verified; ${res.attention_required_count} item(s) require your attention.`
        : `Evidence integrity verification completed. All ${res.verified_count} of ${res.total_evidence} registered evidence item(s) have passed SHA-256 verification.`;
    return {
      content: lines ? `${modeNotice}${summaryLine}\n${lines}` : `${modeNotice}${summaryLine}`,
      tool_traces: [
        {
          tool: 'inspect_evidence',
          summary: `Checked ${res.items.length} evidence record(s)`,
          record_count: res.items.length,
        },
      ],
      citations: res.items.map((i) => i.file_name),
    };
  }

  // 8. Indicators search & grouping
  if (lower.includes('indicator') || lower.includes('ipv4') || lower.includes('ip ') || lower.includes('domain')) {
    const indType = lower.includes('ip')
      ? 'IPv4'
      : lower.includes('domain')
      ? 'Domain'
      : lower.includes('email')
      ? 'Email'
      : undefined;
    const res = toolSearchIndicators({
      case_ref_or_id: caseRef ?? undefined,
      indicator_type: indType,
    });
    const groupSummary = Object.entries(res.grouped_by_type)
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ');
    const lines = res.indicators
      .map(
        (i) =>
          `- [${i.indicator_ref}] ${i.indicator_type}: ${i.value} (${i.confidence}) -> Case ${i.case_ref ?? 'Unlinked'} (${i.source_ref})`
      )
      .join('\n');
    return {
      content: `${modeNotice}Found ${res.total_matching} matching registered indicator(s)${
        groupSummary ? ` (${groupSummary})` : ''
      }:\n${lines || 'No matching indicators found.'}`,
      tool_traces: [
        {
          tool: 'search_indicators',
          summary: `Queried indicators (${res.total_matching} match)`,
          record_count: res.total_matching,
        },
      ],
      citations: res.indicators.map((i) => i.indicator_ref),
    };
  }

  // 9. Timeline summary & gaps
  if (lower.includes('timeline') || lower.includes('chronolog') || lower.includes('gap')) {
    const res = toolAnalyzeTimeline({ case_ref_or_id: caseRef ?? undefined });
    if (res.event_count === 0) {
      return {
        content: `${modeNotice}No timeline events are currently recorded in NEXUS SENTINEL.`,
        tool_traces: [{ tool: 'analyze_timeline', summary: '0 timeline events', record_count: 0 }],
        citations: ['TIMELINE_AUDIT'],
      };
    }
    const lines = res.events
      .map((e) => `- ${e.event_timestamp.slice(0, 16)}Z | ${e.case_ref ?? 'General'} | ${e.title}`)
      .join('\n');
    const flags =
      res.consistency_audit.inconsistencies.length > 0
        ? res.consistency_audit.inconsistencies
            .map((i) => `- [${i.severity}] ${i.code}: ${i.detail}`)
            .join('\n')
        : 'No chronological gaps or timestamp anomalies detected.';
    return {
      content: `${modeNotice}Timeline Analysis (${res.event_count} events ordered chronologically):\n${lines}\n\nConsistency Findings (${res.consistency_audit.flagged_count} flagged):\n${flags}`,
      tool_traces: [
        {
          tool: 'analyze_timeline',
          summary: `Audited ${res.event_count} timeline events`,
          record_count: res.event_count,
        },
      ],
      citations: ['TIMELINE_AUDIT'],
    };
  }

  // 10. System / Backup / Audit Logs
  if (
    lower.includes('backup') ||
    lower.includes('audit') ||
    lower.includes('system') ||
    lower.includes('version') ||
    lower.includes('storage') ||
    lower.includes('database')
  ) {
    const tel = await toolGetSystemTelemetry(role, true);
    const auditLines =
      tel.recent_audit_events.length > 0
        ? tel.recent_audit_events
            .slice(0, 5)
            .map((a) => `- ${a.created_at.slice(11, 19)}Z | ${a.action} | ${a.details}`)
            .join('\n')
        : '- No audit entries available for current clearance.';
    return {
      content: `${modeNotice}System Diagnostics — ${tel.application_name} v${tel.application_version}\n- Database Status: ${tel.database_status}\n- Backup Status: ${tel.backup_status}\n- Storage Usage: ${tel.storage_usage.evidence_and_portrait_buffers} across ${tel.storage_usage.evidence_buffer_count} evidence buffer(s) (Process RSS: ${tel.storage_usage.process_rss})\n- C++20 Core: ${tel.cpp_core.available ? 'Nominal' : 'Degraded'}\n\nLatest Activity Events:\n${auditLines}`,
      tool_traces: [
        {
          tool: 'get_system_telemetry',
          summary: `Inspected telemetry & ${tel.recent_audit_events.length} audit events`,
          record_count: tel.recent_audit_events.length,
        },
      ],
      citations: ['SYSTEM_TELEMETRY'],
    };
  }

  // Fallback for open-ended queries while offline
  return {
    content: `${modeNotice}I am operating in limited offline command mode and cannot run open-ended generative reasoning without an active server AI provider. Supported local commands include:\n- "Show me all open cases"\n- "Summarise case NX-2026-001" (or CC-2026-001)\n- "How many evidence items have passed integrity verification?"\n- "Find all IP indicators associated with this case"\n- "Generate a summary of the investigation timeline"\n- "Show me the latest audit events"\n- "Check whether a backup exists"\n- "Explain what SHA-256 means"`,
    tool_traces: [{ tool: 'offline_router', summary: 'Listed supported local offline commands' }],
    citations: ['OFFLINE_HELP'],
  };
}
