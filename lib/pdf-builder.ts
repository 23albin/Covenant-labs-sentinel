import type {
  CaseRecord,
  EntityRecord,
  EvidenceRecord,
  IntelligenceReportRecord,
  RelationshipRecord,
  TimelineEventRecord,
} from '@/types/sentinel';

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxChars = 88): string[] {
  const words = text.replace(/\r/g, '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > maxChars) {
      if (current) lines.push(current);
      current = word.length > maxChars ? word.slice(0, maxChars) : word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface PdfReportInput {
  report: IntelligenceReportRecord;
  caseRecord: CaseRecord;
  entities: EntityRecord[];
  relationships: RelationshipRecord[];
  timeline: TimelineEventRecord[];
  evidence: EvidenceRecord[];
}

interface LineSpec {
  text: string;
  size: number;
  bold?: boolean;
  spacingAfter?: number;
}

/**
 * Generates a valid multi-page PDF 1.4 binary buffer containing structured
 * Covenant-Cyber intelligence report sections.
 */
export function buildIntelligenceReportPdf(data: PdfReportInput): Buffer {
  const lines: LineSpec[] = [];
  const addHeading = (text: string) => {
    lines.push({ text: '', size: 10, spacingAfter: 4 });
    lines.push({ text: text.toUpperCase(), size: 11, bold: true, spacingAfter: 6 });
  };
  const addParagraph = (text: string, size = 9.5) => {
    for (const para of text.split('\n')) {
      for (const wrapped of wrapLine(para, 90)) {
        lines.push({ text: wrapped, size, spacingAfter: 3 });
      }
    }
  };

  lines.push({
    text: 'COVENANT-CYBER // INTELLIGENCE ANALYSIS REPORT',
    size: 14,
    bold: true,
    spacingAfter: 6,
  });
  lines.push({
    text: `Report Ref: ${data.report.report_ref}   |   Case Ref: ${data.caseRecord.case_ref}   |   Date: ${data.report.created_at.slice(0, 10)}`,
    size: 9.5,
    spacingAfter: 4,
  });
  lines.push({
    text: `Notice: Lawful Educational & Fictional Training Dataset Only - Not Operational Surveillance`,
    size: 8.5,
    spacingAfter: 10,
  });

  addHeading('1. Case Summary');
  addParagraph(`Title: ${data.caseRecord.title}`);
  addParagraph(`Status: ${data.caseRecord.status}   |   Priority: ${data.caseRecord.priority}`);
  addParagraph(data.caseRecord.description);

  addHeading('2. Relevant Entities');
  if (data.entities.length === 0) {
    addParagraph('No entities currently linked to this case.');
  } else {
    for (const ent of data.entities) {
      addParagraph(`- [${ent.entity_type}] ${ent.name} (${ent.risk_tier}): ${ent.summary}`);
    }
  }

  addHeading('3. Documented Relationship Matrix');
  if (data.relationships.length === 0) {
    addParagraph('No documented relationships linked to this case.');
  } else {
    for (const rel of data.relationships) {
      addParagraph(
        `- ${rel.source_name ?? rel.source_entity_id} --(${rel.relation_type} / ${rel.confidence})--> ${rel.target_name ?? rel.target_entity_id}: ${rel.description}`
      );
    }
  }

  addHeading('4. Chronological Timeline');
  if (data.timeline.length === 0) {
    addParagraph('No chronological timeline events recorded.');
  } else {
    for (const ev of data.timeline) {
      addParagraph(`- ${ev.event_timestamp} | ${ev.title}: ${ev.description}`);
    }
  }

  addHeading('5. Attached Digital Evidence References');
  if (data.evidence.length === 0) {
    addParagraph('No digital evidence records attached.');
  } else {
    for (const ev of data.evidence) {
      addParagraph(
        `- ${ev.title} (${ev.file_name}, v${ev.version}, ${ev.integrity_status}) | SHA-256: ${ev.sha256_hash}`
      );
    }
    addParagraph(
      'Note: SHA-256 checksums verify file bit-level consistency only and do not independently prove authenticity or establish legal chain of custody.'
    );
  }

  addHeading('6. Analyst Observations');
  addParagraph(data.report.analyst_observations);

  addHeading('7. Source References');
  addParagraph(data.report.source_references);

  addHeading('8. Uncertainty & Limitations');
  addParagraph(data.report.uncertainty_limitations);

  // Paginate onto US Letter (612 x 792)
  const pages: string[] = [];
  let currentOps: string[] = [];
  let y = 748;

  const pushHeaderFooter = (pageNum: number) => {
    currentOps.push(
      `BT /F1 8 Tf 50 32 Td (Covenant-Cyber Intelligence Workstation - Fictional / Authorised Data Only - Page ${pageNum}) Tj ET`
    );
  };

  let pageNumber = 1;
  pushHeaderFooter(pageNumber);

  for (const item of lines) {
    const lineHeight = item.size + (item.spacingAfter ?? 3);
    if (y - lineHeight < 54) {
      pages.push(currentOps.join('\n'));
      currentOps = [];
      pageNumber += 1;
      y = 748;
      pushHeaderFooter(pageNumber);
    }
    if (item.text.length > 0) {
      const fontRef = item.bold ? '/F2' : '/F1';
      currentOps.push(
        `BT ${fontRef} ${item.size} Tf 50 ${y.toFixed(1)} Td (${escapePdfText(item.text)}) Tj ET`
      );
    }
    y -= lineHeight;
  }
  pages.push(currentOps.join('\n'));

  // Build PDF object table
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  const pageObjIds: number[] = [];
  const contentObjIds: number[] = [];
  let nextId = 5;
  for (let i = 0; i < pages.length; i++) {
    pageObjIds.push(nextId++);
    contentObjIds.push(nextId++);
  }
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n'
  );

  for (let i = 0; i < pages.length; i++) {
    const pId = pageObjIds[i];
    const cId = contentObjIds[i];
    const stream = pages[i];
    objects.push(
      `${pId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${cId} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
