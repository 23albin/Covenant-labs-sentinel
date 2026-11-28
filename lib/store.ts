import crypto from 'node:crypto';
import type {
  AuditLogRecord,
  CaseNote,
  CaseRecord,
  EntityRecord,
  EvidenceRecord,
  EvidenceVersionRecord,
  GeoMarkerRecord,
  GeoRouteRecord,
  IndicatorRecord,
  IntelligenceReportRecord,
  JarvisMessage,
  JarvisPendingAction,
  PersonnelRecord,
  RelationshipRecord,
  TimelineEventRecord,
} from '@/types/sentinel';

export interface SystemSettingRecord {
  key: string;
  value: string;
  updated_by: string | null;
  updated_at: string;
}

export interface EvidenceStoreRecord extends EvidenceRecord {
  metadata_json: string;
}

export interface IntelligenceReportStoreRecord extends IntelligenceReportRecord {
  attached_evidence_ids_json: string;
}

export interface CovenantMemoryStore {
  cases: CaseRecord[];
  caseNotes: CaseNote[];
  personnel: PersonnelRecord[];
  personnelPhotos: Map<string, { buffer: Buffer; mimeType: string; ext: string; version: string }>;
  entities: EntityRecord[];
  relationships: RelationshipRecord[];
  geoMarkers: GeoMarkerRecord[];
  geoRoutes: GeoRouteRecord[];
  evidence: EvidenceStoreRecord[];
  evidenceVersions: EvidenceVersionRecord[];
  evidenceBuffers: Map<string, Buffer>;
  timelineEvents: TimelineEventRecord[];
  indicators: IndicatorRecord[];
  reports: IntelligenceReportStoreRecord[];
  auditLogs: AuditLogRecord[];
  settings: SystemSettingRecord[];
  jarvisHistory: JarvisMessage[];
  jarvisPendingActions: Map<string, JarvisPendingAction>;
}

function createInitialEmptyStore(): CovenantMemoryStore {
  const now = new Date().toISOString();

  const settings: SystemSettingRecord[] = [
    {
      key: 'classification_banner',
      value: 'AUTHORISED WORKSPACE // IN-MEMORY SOLO SESSION',
      updated_by: 'local-workstation',
      updated_at: now,
    },
    { key: 'max_upload_mb', value: '5', updated_by: 'local-workstation', updated_at: now },
    { key: 'rate_limit_rpm', value: '600', updated_by: 'local-workstation', updated_at: now },
    { key: 'cpp_engine_enabled', value: 'true', updated_by: 'local-workstation', updated_at: now },
    { key: 'jarvis_provider', value: 'gemini', updated_by: 'local-workstation', updated_at: now },
    {
      key: 'jarvis_model',
      value: 'gemini-4-hydrogen',
      updated_by: 'local-workstation',
      updated_at: now,
    },
  ];

  const auditLogs: AuditLogRecord[] = [
    {
      id: crypto.randomUUID(),
      operator_id: null,
      operator_email: 'local@covenant-cyber',
      operator_role: 'Administrator',
      action: 'WORKSPACE_INITIALIZED',
      resource_type: 'SYSTEM',
      resource_id: 'in-memory',
      details: 'Initialized clean Covenant-Cyber in-memory workstation (0 records).',
      created_at: now,
    },
  ];

  const jarvisHistory: JarvisMessage[] = [
    {
      id: 'jarvis-greeting-init',
      role: 'assistant',
      content: 'Good day, operator. JARVIS is online. How may I assist you?',
      timestamp: now,
      mode: 'gemini',
      citations: ['COVENANT-CYBER', 'NEXUS SENTINEL'],
    },
  ];

  return {
    cases: [],
    caseNotes: [],
    personnel: [],
    personnelPhotos: new Map(),
    entities: [],
    relationships: [],
    geoMarkers: [],
    geoRoutes: [],
    evidence: [],
    evidenceVersions: [],
    evidenceBuffers: new Map(),
    timelineEvents: [],
    indicators: [],
    reports: [],
    auditLogs,
    settings,
    jarvisHistory,
    jarvisPendingActions: new Map(),
  };
}

const globalForStore = globalThis as unknown as {
  __covenantMemoryStore?: CovenantMemoryStore;
};

export function getStore(): CovenantMemoryStore {
  if (!globalForStore.__covenantMemoryStore) {
    globalForStore.__covenantMemoryStore = createInitialEmptyStore();
  }
  return globalForStore.__covenantMemoryStore;
}

export function resetStore(): CovenantMemoryStore {
  globalForStore.__covenantMemoryStore = createInitialEmptyStore();
  return globalForStore.__covenantMemoryStore;
}
