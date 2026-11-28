-- NEXUS SENTINEL PostgreSQL Migration 001
-- UUID identifiers, Relational Constraints, Audit Trail, and Row Level Security (RLS)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE operators (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('Administrator', 'Senior Analyst', 'Analyst', 'Read-only Operator')),
    department TEXT NOT NULL DEFAULT 'Analytical Division',
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Suspended')),
    last_active_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_ref TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Open', 'Active', 'Under Review', 'Closed')),
    priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High', 'Critical')),
    assigned_operator_id UUID REFERENCES operators(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE personnel (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assigned_id TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    date_of_birth DATE NOT NULL,
    occupation TEXT NOT NULL,
    organisation TEXT NOT NULL,
    contact_details TEXT NOT NULL,
    image_url TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    is_fictional BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE entities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('Person', 'Organisation', 'Case', 'Location', 'Event', 'Evidence')),
    case_id UUID REFERENCES cases(id) ON DELETE SET NULL,
    personnel_id UUID REFERENCES personnel(id) ON DELETE SET NULL,
    summary TEXT NOT NULL DEFAULT '',
    risk_tier TEXT NOT NULL DEFAULT 'Routine',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE relationships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_entity_id UUID NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
    target_entity_id UUID NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
    relation_type TEXT NOT NULL,
    description TEXT NOT NULL,
    confidence TEXT NOT NULL DEFAULT 'Verified',
    weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    case_id UUID REFERENCES cases(id) ON DELETE SET NULL,
    created_by UUID REFERENCES operators(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE geo_markers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID REFERENCES cases(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    precision_note TEXT NOT NULL DEFAULT 'Approximate / Fictional Training Sector',
    description TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID REFERENCES cases(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size BIGINT NOT NULL,
    storage_path TEXT NOT NULL,
    sha256_hash CHAR(64) NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    integrity_status TEXT NOT NULL DEFAULT 'Verified',
    last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    uploaded_by UUID REFERENCES operators(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE timeline_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
    event_timestamp TIMESTAMPTZ NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    entity_id UUID REFERENCES entities(id) ON DELETE SET NULL,
    evidence_id UUID REFERENCES evidence(id) ON DELETE SET NULL,
    created_by UUID REFERENCES operators(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE intelligence_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    report_ref TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    analyst_observations TEXT NOT NULL,
    source_references TEXT NOT NULL,
    uncertainty_limitations TEXT NOT NULL,
    generated_by UUID REFERENCES operators(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id UUID,
    operator_email TEXT NOT NULL,
    operator_role TEXT NOT NULL,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    details TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security (PostgreSQL / Supabase)
ALTER TABLE operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE personnel ENABLE ROW LEVEL SECURITY;
ALTER TABLE entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE geo_markers ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE timeline_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE intelligence_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Example RLS Policies using session role variables (set via app.current_operator_role / app.current_operator_id)
CREATE POLICY cases_read_active_operators ON cases
    FOR SELECT
    USING (current_setting('app.current_operator_role', true) IN ('Administrator', 'Senior Analyst', 'Analyst', 'Read-only Operator'));

CREATE POLICY cases_write_analysts ON cases
    FOR ALL
    USING (current_setting('app.current_operator_role', true) IN ('Administrator', 'Senior Analyst', 'Analyst'))
    WITH CHECK (current_setting('app.current_operator_role', true) IN ('Administrator', 'Senior Analyst', 'Analyst'));

CREATE POLICY operators_admin_only ON operators
    FOR ALL
    USING (current_setting('app.current_operator_role', true) = 'Administrator')
    WITH CHECK (current_setting('app.current_operator_role', true) = 'Administrator');

CREATE POLICY audit_logs_read_privileged ON audit_logs
    FOR SELECT
    USING (current_setting('app.current_operator_role', true) IN ('Administrator', 'Senior Analyst'));
