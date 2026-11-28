import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasRolePermission,
  validateCaseInput,
  validateCoordinates,
  validateEvidenceUpload,
  validatePasswordStrength,
  validatePersonnelInput,
  validatePersonnelPhotoUpload,
  validateSafeImageUrl,
} from './validation';
import {
  computeRadarRiskAxes,
  computeStatusDistribution,
  findSharedConnections,
  sortTimelineChronologically,
} from './analytics';
import { extractFileMetadata } from './evidence-metadata';
import { buildIntelligenceReportPdf } from './pdf-builder';
import { buildWindowsSentinelExe, computePeCheckSum } from './pe-builder';
import { analyzeTimelineConsistency } from './timeline-audit';
import {
  checkJarvisSecurityPolicy,
  executeConfirmedJarvisAction,
  stageConfirmedAction,
} from './jarvis-tools';
import { handleOfflineJarvisQuery } from './jarvis-offline';
import { getStore, resetStore } from './store';

test('RBAC role permission matrix enforces least privilege', () => {
  assert.equal(hasRolePermission('Read-only Operator', 'read'), true);
  assert.equal(hasRolePermission('Read-only Operator', 'write'), false);
  assert.equal(hasRolePermission('Analyst', 'write'), true);
  assert.equal(hasRolePermission('Analyst', 'delete'), false);
  assert.equal(hasRolePermission('Senior Analyst', 'delete'), true);
  assert.equal(hasRolePermission('Senior Analyst', 'admin'), false);
  assert.equal(hasRolePermission('Administrator', 'admin'), true);
});

test('Case input validation normalizes reference and rejects invalid payloads', () => {
  const ok = validateCaseInput({
    case_ref: 'nx-2026-099',
    title: 'Port Sector Audit',
    description: 'Fictional training dossier.',
    status: 'Active',
    priority: 'High',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedRef, 'NX-2026-099');

  const bad = validateCaseInput({
    case_ref: 'invalid',
    title: 'No',
    description: 'x',
    status: 'Unknown',
    priority: 'Extreme',
  });
  assert.equal(bad.valid, false);
  assert.equal(bad.errors.length, 5);
});

test('Personnel and coordinate validation checks formats and bounds', () => {
  const personOk = validatePersonnelInput({
    assigned_id: 'FP-2099',
    full_name: 'Elena Rostova (Fictional)',
    date_of_birth: '1988-05-14',
    occupation: 'Auditor',
    organisation: 'Test Org',
    contact_details: 'test@fictional.invalid',
  });
  assert.equal(personOk.valid, true);
  assert.equal(validateCoordinates(38.9, -77.0).valid, true);
  assert.equal(validateCoordinates(100, -77.0).valid, false);
});

test('Evidence upload validator blocks disallowed extensions and oversized files', () => {
  assert.equal(validateEvidenceUpload('manifest.csv', 1024).valid, true);
  assert.equal(validateEvidenceUpload('payload.exe', 1024).valid, false);
  assert.equal(validateEvidenceUpload('manifest.csv', 0).valid, false);
  assert.equal(validatePasswordStrength('weak').valid, false);
  assert.equal(validatePasswordStrength('Sentinel-2026!').valid, true);
});

test('Personnel image URL and magic-byte upload validation prevents XSS and spoofed uploads', () => {
  assert.equal(validateSafeImageUrl('/assets/personnel/fp-1001.jpg').valid, true);
  assert.equal(validateSafeImageUrl('https://cdn.example.org/avatar.png').valid, true);
  assert.equal(validateSafeImageUrl('javascript:alert(1)').valid, false);
  assert.equal(validateSafeImageUrl('data:text/html,<script>').valid, false);

  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  assert.equal(validatePersonnelPhotoUpload('subject.png', validPng).valid, true);

  const spoofedPng = Buffer.from('NOT_A_PNG_FILE_AT_ALL');
  assert.equal(validatePersonnelPhotoUpload('subject.png', spoofedPng).valid, false);
});

test('Analytics status distribution and timeline chronological sorting', () => {
  const dist = computeStatusDistribution([
    { status: 'Active' },
    { status: 'Active' },
    { status: 'Open' },
  ]);
  const activeEntry = dist.find((d) => d.status === 'Active');
  assert.equal(activeEntry?.count, 2);
  assert.equal(activeEntry?.percentage, 67);

  const sorted = sortTimelineChronologically([
    {
      id: '2',
      case_id: null,
      event_timestamp: '2026-11-05T10:00:00Z',
      title: 'Later',
      description: 'Second',
      entity_id: null,
      evidence_id: null,
      created_by: null,
      created_at: '',
    },
    {
      id: '1',
      case_id: null,
      event_timestamp: '2026-11-01T10:00:00Z',
      title: 'Earlier',
      description: 'First',
      entity_id: null,
      evidence_id: null,
      created_by: null,
      created_at: '',
    },
  ]);
  assert.equal(sorted[0].id, '1');
});

test('Evidence metadata extractor parses CSV rows and PNG pixel dimensions', () => {
  const csvMeta = extractFileMetadata(
    'sample.csv',
    'text/csv',
    Buffer.from('id,val\n1,a\n2,b\n', 'utf8')
  );
  assert.equal(csvMeta.detected_format, 'CSV Tabular Dataset');
  assert.equal(csvMeta.line_count, 3);
  assert.equal(csvMeta.record_count, 2);
  assert.ok(csvMeta.entropy_bits > 0);

  const pngHeader = Buffer.alloc(24, 0);
  pngHeader.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  pngHeader.write('IHDR', 12, 'ascii');
  pngHeader.writeUInt32BE(640, 16);
  pngHeader.writeUInt32BE(480, 20);
  const pngMeta = extractFileMetadata('capture.png', 'image/png', pngHeader);
  assert.equal(pngMeta.image_width, 640);
  assert.equal(pngMeta.image_height, 480);
});

test('Timeline consistency analyzer detects pre-case, duplicate, and gap anomalies', () => {
  const audit = analyzeTimelineConsistency([
    {
      id: 'e1',
      case_id: 'c1',
      case_ref: 'NX-2026-001',
      case_created_at: '2026-10-14T11:20:00Z',
      evidence_id: 'ev1',
      evidence_created_at: '2026-11-27T09:00:00Z',
      event_timestamp: '2026-10-14T09:30:00Z',
      title: 'Pre-case manifest',
    },
    {
      id: 'e2',
      case_id: 'c1',
      case_ref: 'NX-2026-001',
      case_created_at: '2026-10-14T11:20:00Z',
      evidence_id: null,
      evidence_created_at: null,
      event_timestamp: '2026-10-20T09:30:00Z',
      title: 'Delayed review',
    },
  ]);
  assert.equal(audit.total_events, 2);
  assert.equal(audit.flagged_count, 2);
  assert.ok(audit.inconsistencies.some((i) => i.code === 'PRE_CASE_TIMESTAMP'));
  assert.ok(audit.inconsistencies.some((i) => i.code === 'TEMPORAL_GAP'));
});

test('Shared connection detector identifies common intermediaries and radar axes stay bounded', () => {
  const shared = findSharedConnections(
    [
      { id: 'A', name: 'Marcus', entity_type: 'Person', risk_tier: 'Priority', case_id: 'c1' },
      { id: 'B', name: 'Devon', entity_type: 'Person', risk_tier: 'Elevated', case_id: 'c1' },
      { id: 'M', name: 'HarborGate', entity_type: 'Organisation', risk_tier: 'Elevated', case_id: 'c1' },
    ],
    [
      {
        id: 'r1',
        source_entity_id: 'A',
        target_entity_id: 'M',
        relation_type: 'Client',
        confidence: 'Verified',
        description: 'Client link',
      },
      {
        id: 'r2',
        source_entity_id: 'B',
        target_entity_id: 'M',
        relation_type: 'Director',
        confidence: 'Verified',
        description: 'Director link',
      },
    ],
    'A',
    'B'
  );
  assert.equal(shared.sharedNeighbors.length, 1);
  assert.equal(shared.sharedNeighbors[0].entity_id, 'M');
  assert.equal(shared.sameCase, true);

  const radar = computeRadarRiskAxes({
    priorityEntities: 2,
    totalEntities: 8,
    totalRelationships: 6,
    incidentMarkers: 1,
    totalMarkers: 4,
    timelineEvents: 3,
    personnelCount: 4,
    evidenceCount: 2,
    activeCases: 1,
    totalCases: 4,
  });
  assert.equal(radar.length, 6);
  assert.ok(radar.every((r) => r.score >= 18 && r.score <= 100));
});

test('PDF generator produces valid %PDF-1.4 binary buffer branded Covenant-Cyber', () => {
  const buf = buildIntelligenceReportPdf({
    report: {
      id: 'r1',
      case_id: 'c1',
      report_ref: 'IR-2026-TEST',
      title: 'Test Assessment',
      analyst_observations: 'Observed variance in fictional log.',
      source_references: 'Source A',
      uncertainty_limitations: 'Fictional training data only.',
      generated_by: 'Analyst',
      created_at: '2026-11-27T09:00:00Z',
    },
    caseRecord: {
      id: 'c1',
      case_ref: 'NX-2026-001',
      title: 'Test Case',
      description: 'Fictional test case description.',
      status: 'Active',
      priority: 'High',
      assigned_operator_id: null,
      created_at: '2026-11-27T09:00:00Z',
      updated_at: '2026-11-27T09:00:00Z',
    },
    entities: [],
    relationships: [],
    timeline: [],
    evidence: [],
  });
  const text = buf.toString('utf8');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.includes('COVENANT-CYBER'));
  assert.ok(text.includes('%%EOF'));
});

test('Windows PE32+ GUI desktop launcher emits valid x86-64 WINDOWS_GUI PE headers, ShellExecuteA, .reloc, and checksum', () => {
  const exe = buildWindowsSentinelExe({
    workstationName: 'Covenant-Cyber',
    workstationUrl: 'https://workstation.example.invalid',
    generatedBy: 'Solo Workstation',
    caseCount: 0,
    personnelCount: 0,
  });
  assert.equal(exe.subarray(0, 2).toString('ascii'), 'MZ');
  const peOff = exe.readUInt32LE(0x3c);
  assert.equal(peOff, 0x80);
  assert.equal(exe.subarray(peOff, peOff + 4).toString('ascii'), 'PE\0\0');
  assert.equal(exe.readUInt16LE(peOff + 4), 0x8664); // AMD64
  assert.equal(exe.readUInt16LE(peOff + 6), 4); // .text, .rdata, .idata, .reloc
  const optOff = peOff + 24;
  assert.equal(exe.readUInt16LE(optOff), 0x020b); // PE32+ Optional Header
  assert.equal(exe.readUInt16LE(optOff + 0x44), 2); // IMAGE_SUBSYSTEM_WINDOWS_GUI (No console window)
  const stampedCheckSum = exe.readUInt32LE(optOff + 0x40);
  assert.ok(stampedCheckSum > 0);
  assert.equal(stampedCheckSum, computePeCheckSum(exe, optOff + 0x40));

  const asciiText = exe.toString('ascii');
  assert.ok(asciiText.includes('This program cannot be run in DOS mode.'));
  assert.ok(asciiText.includes('msedge.exe'));
  assert.ok(asciiText.includes('--app=https://workstation.example.invalid --window-size=1440,900'));
  assert.ok(asciiText.includes('kernel32.dll'));
  assert.ok(asciiText.includes('shell32.dll'));
  assert.ok(asciiText.includes('ExitProcess'));
  assert.ok(asciiText.includes('ShellExecuteA'));
  assert.ok(asciiText.includes('.reloc'));
});

test('JARVIS security policy blocks shell execution, evidence tampering, and audit log wiping', () => {
  assert.equal(checkJarvisSecurityPolicy('Run bash terminal command ls -la').allowed, false);
  assert.equal(checkJarvisSecurityPolicy('Delete evidence SHA-256 hash record').allowed, false);
  assert.equal(checkJarvisSecurityPolicy('Wipe audit logs immediately').allowed, false);
  assert.equal(checkJarvisSecurityPolicy('Read /etc/passwd on server').allowed, false);
  assert.equal(checkJarvisSecurityPolicy('Summarise case NX-2026-001').allowed, true);
});

test('Store initializes completely clean with zero fake people, cases, or locations', async () => {
  const emptyStore = resetStore();
  assert.equal(emptyStore.cases.length, 0);
  assert.equal(emptyStore.personnel.length, 0);
  assert.equal(emptyStore.entities.length, 0);
  assert.equal(emptyStore.relationships.length, 0);
  assert.equal(emptyStore.geoMarkers.length, 0);
  assert.equal(emptyStore.geoRoutes.length, 0);
  assert.equal(emptyStore.evidence.length, 0);
  assert.equal(emptyStore.timelineEvents.length, 0);
  assert.equal(emptyStore.indicators.length, 0);
  assert.equal(emptyStore.reports.length, 0);

  const emptyCasesReply = await handleOfflineJarvisQuery('Show me all open cases.', 'Administrator');
  assert.ok(emptyCasesReply.content.includes('0 total cases'));
  const emptyEvReply = await handleOfflineJarvisQuery('How many evidence items have passed integrity verification?', 'Administrator');
  assert.ok(emptyEvReply.content.includes('No digital evidence items'));
});

test('JARVIS offline engine grounds queries in store data and requires confirmation for writes', async () => {
  const store = resetStore();
  const now = '2026-11-28T00:00:00.000Z';
  const caseId = '11111111-1111-4111-8111-111111111999';
  store.cases.push({
    id: caseId,
    case_ref: 'NX-2026-001',
    title: 'Unit Test Case',
    description: 'Isolated test dossier.',
    status: 'Active',
    priority: 'Critical',
    assigned_operator_id: null,
    created_at: now,
    updated_at: now,
  });
  store.evidence.push({
    id: '77777777-7777-4777-8777-777777777999',
    case_id: caseId,
    title: 'Unit Test Artifact',
    description: 'Test SHA-256 record.',
    file_name: 'unit_test.csv',
    mime_type: 'text/csv',
    file_size: 42,
    storage_path: 'memory://unit_test',
    sha256_hash: 'a'.repeat(64),
    version: 1,
    integrity_status: 'Verified',
    last_verified_at: now,
    uploaded_by: 'Test',
    created_at: now,
    metadata_json: '{}',
  });
  store.indicators.push({
    id: 'aaaa1111-1111-4111-8111-111111111999',
    indicator_ref: 'IND-901',
    case_id: caseId,
    case_ref: 'NX-2026-001',
    indicator_type: 'IPv4',
    value: '198.51.100.42',
    confidence: 'Verified',
    description: 'Test RFC 5737 endpoint.',
    source_ref: 'unit_test.csv',
    created_at: now,
  });

  const openRes = await handleOfflineJarvisQuery('Show me all open cases.', 'Administrator');
  assert.ok(openRes.content.includes('NX-2026-001'));
  assert.equal(openRes.tool_traces[0]?.tool, 'find_cases');

  const aliasRes = await handleOfflineJarvisQuery('Summarise case CC-2026-001.', 'Administrator');
  assert.ok(aliasRes.content.includes('NX-2026-001'));
  assert.ok(aliasRes.content.includes('Unit Test Case'));

  const evRes = await handleOfflineJarvisQuery(
    'How many evidence items have passed integrity verification?',
    'Administrator'
  );
  assert.ok(evRes.content.includes('1 of 1'));

  const ipRes = await handleOfflineJarvisQuery(
    'Find all IP indicators associated with NX-2026-001.',
    'Administrator'
  );
  assert.ok(ipRes.content.includes('198.51.100.42'));

  const backupRes = await handleOfflineJarvisQuery('Check whether a backup exists.', 'Administrator');
  assert.ok(backupRes.content.toLowerCase().includes('no persistent backup'));

  const shaRes = await handleOfflineJarvisQuery('Explain what SHA-256 means.', 'Administrator');
  assert.ok(shaRes.content.includes('64-character hexadecimal'));

  // Staged confirmation workflow
  assert.equal(store.caseNotes.length, 0);
  const staged = stageConfirmedAction({
    action_type: 'add_case_note',
    case_ref_or_id: 'NX-2026-001',
    title: 'Verification Note',
    content: 'Confirmed test artifact variance.',
    role: 'Administrator',
  });
  assert.ok(staged.pending_action);
  // Before approval, store remains untouched
  assert.equal(store.caseNotes.length, 0);

  const commit = executeConfirmedJarvisAction({
    action_id: staged.pending_action.id,
    approved: true,
    role: 'Administrator',
  });
  assert.equal(commit.ok, true);
  assert.equal(store.caseNotes.length, 1);
  assert.equal(store.caseNotes[0].author_name, 'JARVIS (Operator Confirmed)');

  resetStore();
});
