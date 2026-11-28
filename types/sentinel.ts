export type OperatorRole =
  | 'Administrator'
  | 'Senior Analyst'
  | 'Analyst'
  | 'Read-only Operator';

export type CaseStatus = 'Open' | 'Active' | 'Under Review' | 'Closed';
export type CasePriority = 'Low' | 'Medium' | 'High' | 'Critical';
export type EntityType =
  | 'Person'
  | 'Organisation'
  | 'Case'
  | 'Location'
  | 'Event'
  | 'Evidence';

export type GeoCategory =
  | 'Incident Zone'
  | 'Logistics Hub'
  | 'Infrastructure'
  | 'Field Office'
  | 'Planning Waypoint';

export type NavSection =
  | 'overview'
  | 'jarvis'
  | 'cases'
  | 'personnel'
  | 'entities'
  | 'relationships'
  | 'geospatial'
  | 'evidence'
  | 'timeline'
  | 'reports'
  | 'audit'
  | 'settings';

export interface CaseNote {
  id: string;
  case_id: string;
  author_id: string | null;
  author_name: string;
  content: string;
  created_at: string;
}

export interface CaseRecord {
  id: string;
  case_ref: string;
  title: string;
  description: string;
  status: CaseStatus;
  priority: CasePriority;
  assigned_operator_id: string | null;
  assigned_operator_name?: string | null;
  created_at: string;
  updated_at: string;
  notes?: CaseNote[];
  entity_count?: number;
  evidence_count?: number;
}

export interface PersonnelRecord {
  id: string;
  assigned_id: string;
  full_name: string;
  date_of_birth: string;
  occupation: string;
  organisation: string;
  contact_details: string;
  avatar_initials: string;
  image_url: string;
  notes: string;
  is_fictional: number;
  created_at: string;
  related_cases?: { id: string; case_ref: string; title: string; status: CaseStatus }[];
}

export interface EntityRecord {
  id: string;
  name: string;
  entity_type: EntityType;
  case_id: string | null;
  case_ref?: string | null;
  personnel_id: string | null;
  summary: string;
  risk_tier: 'Routine' | 'Elevated' | 'Priority';
  created_at: string;
}

export interface RelationshipRecord {
  id: string;
  source_entity_id: string;
  target_entity_id: string;
  source_name?: string;
  source_type?: EntityType;
  target_name?: string;
  target_type?: EntityType;
  relation_type: string;
  description: string;
  confidence: 'Verified' | 'Corroborated' | 'Unconfirmed';
  weight: number;
  case_id: string | null;
  case_ref?: string | null;
  created_by: string | null;
  created_at: string;
}

export interface GeoLinkedEvent {
  id: string;
  title: string;
  event_timestamp: string;
}

export interface GeoMarkerRecord {
  id: string;
  case_id: string | null;
  case_ref?: string | null;
  title: string;
  category: GeoCategory;
  latitude: number;
  longitude: number;
  precision_note: string;
  description: string;
  created_at: string;
  linked_events?: GeoLinkedEvent[];
}

export interface GeoRouteRecord {
  id: string;
  case_id: string | null;
  case_ref?: string | null;
  name: string;
  description: string;
  waypoints: [number, number][];
  created_by: string | null;
  created_at: string;
}

export interface EvidenceVersionRecord {
  id: string;
  evidence_id: string;
  version: number;
  file_name: string;
  file_size: number;
  sha256_hash: string;
  note: string;
  created_by: string | null;
  created_at: string;
}

export interface EvidenceMetadataSummary {
  extension: string;
  mime_category: string;
  byte_size: number;
  is_text: boolean;
  detected_format: string;
  line_count: number | null;
  record_count: number | null;
  image_width: number | null;
  image_height: number | null;
  printable_ratio: number;
  entropy_bits: number;
  summary_fields: { label: string; value: string }[];
}

export interface EvidenceRecord {
  id: string;
  case_id: string | null;
  case_ref?: string | null;
  title: string;
  description: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  storage_path: string;
  sha256_hash: string;
  version: number;
  integrity_status: 'Verified' | 'Mismatch' | 'Pending';
  last_verified_at: string;
  uploaded_by: string | null;
  created_at: string;
  versions?: EvidenceVersionRecord[];
  metadata?: EvidenceMetadataSummary | null;
}

export interface TimelineEventRecord {
  id: string;
  case_id: string | null;
  case_ref?: string | null;
  event_timestamp: string;
  title: string;
  description: string;
  entity_id: string | null;
  entity_name?: string | null;
  evidence_id: string | null;
  evidence_title?: string | null;
  created_by: string | null;
  created_at: string;
}

export interface IntelligenceReportRecord {
  id: string;
  case_id: string;
  case_ref?: string;
  case_title?: string;
  report_ref: string;
  title: string;
  analyst_observations: string;
  source_references: string;
  uncertainty_limitations: string;
  attached_evidence_ids?: string[];
  generated_by: string;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  operator_id: string | null;
  operator_email: string;
  operator_role: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  details: string;
  created_at: string;
}

export interface SystemHealthCheck {
  component: string;
  status: 'Nominal' | 'Standby' | 'Degraded' | 'Offline';
  detail: string;
  latency_ms?: number;
}

export interface DashboardPayload {
  metrics: {
    active_cases: number;
    total_cases: number;
    fictional_personnel: number;
    evidence_records: number;
    open_investigations: number;
    total_entities: number;
    total_relationships: number;
    audit_events: number;
  };
  status_distribution: { status: CaseStatus; count: number }[];
  recent_activity: AuditLogRecord[];
  latest_reports: IntelligenceReportRecord[];
  evidence_register: Pick<
    EvidenceRecord,
    'id' | 'case_ref' | 'title' | 'sha256_hash' | 'integrity_status' | 'version'
  >[];
  top_entities: {
    id: string;
    name: string;
    entity_type: EntityType;
    risk_tier: string;
    degree: number;
    summary?: string;
  }[];
  graph_preview?: {
    entities: EntityRecord[];
    relationships: RelationshipRecord[];
  };
  radar_axes?: {
    axis: string;
    score: number;
    raw_count: number;
    detail: string;
  }[];
  operator_activity: {
    id: string;
    full_name: string;
    role: OperatorRole;
    status: string;
    last_active_at: string | null;
    action_count: number;
  }[];
  geo_markers: GeoMarkerRecord[];
  geo_routes: GeoRouteRecord[];
  system_health: SystemHealthCheck[];
}

export interface GraphAnalysisPayload {
  engine: string;
  node_count: number;
  edge_count: number;
  connected_components: number;
  density: number;
  path_found: boolean;
  shortest_path: string[];
  bridges: [string, string][];
  centralities: {
    node_id: string;
    degree: number;
    normalized_degree: number;
    weighted_score: number;
    component_id: number;
  }[];
}

export type IndicatorType = 'IPv4' | 'Domain' | 'SHA-256' | 'Email' | 'Account';

export interface IndicatorRecord {
  id: string;
  indicator_ref: string;
  case_id: string | null;
  case_ref?: string | null;
  indicator_type: IndicatorType;
  value: string;
  confidence: 'Verified' | 'Corroborated' | 'Unconfirmed';
  description: string;
  source_ref: string;
  created_at: string;
}

export type JarvisAssistantState =
  | 'STANDBY'
  | 'LISTENING'
  | 'THINKING'
  | 'ANALYSING'
  | 'RESPONDING'
  | 'ERROR';

export interface JarvisToolTrace {
  tool: string;
  summary: string;
  record_count?: number;
}

export interface JarvisPendingAction {
  id: string;
  action_type: 'add_case_note' | 'create_draft_report';
  title: string;
  description: string;
  case_id: string;
  case_ref: string;
  payload: Record<string, string>;
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface JarvisMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  mode: 'gemini' | 'offline';
  model?: string;
  tool_traces?: JarvisToolTrace[];
  citations?: string[];
  pending_action?: JarvisPendingAction;
  error?: boolean;
}

export interface JarvisStatusPayload {
  provider: 'gemini' | 'offline';
  effective_mode: 'gemini' | 'offline';
  model: string;
  available_models: { id: string; label: string; description: string }[];
  server_key_configured: boolean;
  app_version: string;
  storage_mode: string;
  backup_status: string;
  stats: {
    total_cases: number;
    open_cases: number;
    closed_cases: number;
    verified_evidence: number;
    total_evidence: number;
    total_indicators: number;
    timeline_events: number;
    audit_events: number;
  };
}

