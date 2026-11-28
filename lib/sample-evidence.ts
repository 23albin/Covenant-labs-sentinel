export interface SampleEvidencePreset {
  id: string;
  title: string;
  description: string;
  file_name: string;
  mime_type: string;
  content: string;
  default_case_ref: string;
}

export const SAMPLE_EVIDENCE_PRESETS: SampleEvidencePreset[] = [
  {
    id: 'sample-meridian-dispatch',
    title: 'Sample: Meridian Port Gate Dispatch CSV',
    description:
      'Synthetic customs gate entry log with vessel weight check and clearance operator IDs.',
    file_name: 'sample_port_gate_dispatch.csv',
    mime_type: 'text/csv',
    default_case_ref: 'NX-2026-001',
    content: [
      'entry_id,timestamp_utc,sector_approx,vessel_sim,declared_kg,scale_kg,broker_id',
      'PG-801,2026-10-14T09:15:00Z,SECTOR_4_PORTSMOUTH,MV_AURORA_SIM,18400,18400,FP-1003',
      'PG-802,2026-10-15T12:40:00Z,WAYPOINT_B_CHESAPEAKE,MV_AURORA_SIM,12200,14950,FP-1003',
      'PG-803,2026-10-15T13:05:00Z,WAYPOINT_B_CHESAPEAKE,MV_PACIFIC_SIM,9600,9600,FP-1001',
      '',
    ].join('\n'),
  },
  {
    id: 'sample-scada-diagnostics',
    title: 'Sample: NorthGrid Relay Diagnostics Log',
    description:
      'Synthetic substation packet telemetry excerpt illustrating timestamped anomaly records.',
    file_name: 'sample_northgrid_relay_telemetry.log',
    mime_type: 'text/plain',
    default_case_ref: 'NX-2026-002',
    content: [
      '2026-11-02T14:00:00Z INFO node=NORTHGRID_ALPHA auditor=FP-1002 state=BASELINE_OK',
      '2026-11-02T14:12:10Z WARN node=NORTHGRID_ALPHA metric=optical_attenuation_db value=1.84',
      '2026-11-02T14:15:00Z WARN node=NORTHGRID_ALPHA metric=jitter_ms value=42',
      '2026-11-02T14:28:44Z INFO node=NORTHGRID_ALPHA action=firmware_checksum_verified status=OK',
      '',
    ].join('\n'),
  },
  {
    id: 'sample-clearing-ledger',
    title: 'Sample: Kestrel Cross-Border Clearing JSON',
    description:
      'Synthetic JSON settlement extract linking HarborGate and Kestrel entities for cross-case study.',
    file_name: 'sample_kestrel_settlement.json',
    mime_type: 'application/json',
    default_case_ref: 'NX-2026-003',
    content: JSON.stringify(
      {
        dataset: 'Covenant-Cyber Training Scenario',
        fictional: true,
        clearing_house: 'Kestrel Clearing House',
        intermediary: 'HarborGate Clearing LLC',
        assigned_subject_ids: ['FP-1003', 'FP-1004'],
        batches: [
          { batch_ref: 'KC-901', date: '2026-11-12T08:30:00Z', status: 'Under Review' },
          { batch_ref: 'KC-902', date: '2026-11-14T16:20:00Z', status: 'Reconciled' },
        ],
      },
      null,
      2
    ),
  },
];
