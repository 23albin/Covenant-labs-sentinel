export interface ExtractedFileMetadata {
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

function readUInt24BE(buf: Buffer, offset: number): number {
  return (buf[offset] << 16) | (buf[offset + 1] << 8) | buf[offset + 2];
}

export function extractImageDimensions(
  buf: Buffer,
  ext: string
): { width: number; height: number } | null {
  if (ext === '.png' && buf.byteLength >= 24) {
    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf.subarray(12, 16).toString('ascii') === 'IHDR'
    ) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
      };
    }
  }

  if ((ext === '.jpg' || ext === '.jpeg') && buf.byteLength >= 12) {
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.byteLength) {
        if (buf[i] !== 0xff) {
          i += 1;
          continue;
        }
        const marker = buf[i + 1];
        if (marker === 0xd9 || marker === 0xda) break;
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          const height = buf.readUInt16BE(i + 5);
          const width = buf.readUInt16BE(i + 7);
          return { width, height };
        }
        const segLen = buf.readUInt16BE(i + 2);
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
  }

  if (ext === '.gif' && buf.byteLength >= 10) {
    const hdr = buf.subarray(0, 6).toString('ascii');
    if (hdr === 'GIF87a' || hdr === 'GIF89a') {
      return {
        width: buf.readUInt16LE(6),
        height: buf.readUInt16LE(8),
      };
    }
  }

  // Fallback unused readUInt24BE reference prevention if not needed
  void readUInt24BE;
  return null;
}

export function computeShannonEntropy(buf: Buffer): number {
  if (buf.byteLength === 0) return 0;
  const counts = new Array<number>(256).fill(0);
  for (let i = 0; i < buf.byteLength; i++) {
    counts[buf[i]] += 1;
  }
  let entropy = 0;
  const len = buf.byteLength;
  for (let b = 0; b < 256; b++) {
    if (counts[b] === 0) continue;
    const p = counts[b] / len;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(3));
}

export function extractFileMetadata(
  fileName: string,
  mimeType: string,
  buf: Buffer
): ExtractedFileMetadata {
  const dotIdx = fileName.lastIndexOf('.');
  const extension = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '';
  const byteSize = buf.byteLength;

  let printable = 0;
  for (let i = 0; i < byteSize; i++) {
    const b = buf[i];
    if ((b >= 0x20 && b <= 0x7e) || b === 0x09 || b === 0x0a || b === 0x0d) {
      printable += 1;
    }
  }
  const printableRatio = byteSize > 0 ? Number((printable / byteSize).toFixed(3)) : 0;
  const entropyBits = computeShannonEntropy(buf);

  const textExts = new Set(['.txt', '.csv', '.json', '.log', '.md', '.xml']);
  const imageExts = new Set(['.png', '.jpg', '.jpeg', '.gif']);
  const isText = textExts.has(extension) || (printableRatio >= 0.9 && !imageExts.has(extension));

  let detectedFormat = 'Binary Artifact';
  let mimeCategory = mimeType || 'application/octet-stream';
  let lineCount: number | null = null;
  let recordCount: number | null = null;
  let imageWidth: number | null = null;
  let imageHeight: number | null = null;
  const summaryFields: { label: string; value: string }[] = [];

  if (imageExts.has(extension)) {
    mimeCategory = 'Image Raster';
    const dims = extractImageDimensions(buf, extension);
    if (dims) {
      imageWidth = dims.width;
      imageHeight = dims.height;
      detectedFormat = `${extension.replace('.', '').toUpperCase()} (${dims.width}x${dims.height})`;
      summaryFields.push({ label: 'Dimensions', value: `${dims.width} x ${dims.height} px` });
    } else {
      detectedFormat = `${extension.replace('.', '').toUpperCase()} Image`;
    }
  } else if (extension === '.pdf' || buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    mimeCategory = 'PDF Document';
    const header = buf.subarray(0, 8).toString('ascii').trim();
    detectedFormat = header.startsWith('%PDF-') ? header : 'PDF Document';
    const pageMatches = buf.toString('latin1').match(/\/Type\s*\/Page\b/g);
    if (pageMatches) {
      recordCount = pageMatches.length;
      summaryFields.push({ label: 'PDF Pages', value: String(pageMatches.length) });
    }
  } else if (isText) {
    const text = buf.toString('utf8');
    const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
    lineCount = lines.length;
    mimeCategory = 'Structured Text';
    summaryFields.push({ label: 'Lines', value: String(lineCount) });

    if (extension === '.csv') {
      detectedFormat = 'CSV Tabular Dataset';
      const headerCols = lines[0] ? lines[0].split(',').length : 0;
      recordCount = Math.max(0, lines.length - 1);
      summaryFields.push({ label: 'Data Rows', value: String(recordCount) });
      summaryFields.push({ label: 'Columns', value: String(headerCols) });
    } else if (extension === '.json') {
      detectedFormat = 'JSON Document';
      try {
        const parsed = JSON.parse(text) as unknown;
        if (Array.isArray(parsed)) {
          recordCount = parsed.length;
          summaryFields.push({ label: 'JSON Items', value: String(parsed.length) });
        } else if (parsed && typeof parsed === 'object') {
          const keys = Object.keys(parsed as Record<string, unknown>);
          recordCount = keys.length;
          summaryFields.push({ label: 'Top-Level Keys', value: keys.slice(0, 6).join(', ') });
        }
      } catch {
        detectedFormat = 'Malformed JSON Text';
      }
    } else if (extension === '.log') {
      detectedFormat = 'Timestamped System Log';
      const tsMatches = text.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/g);
      recordCount = tsMatches ? tsMatches.length : lineCount;
      summaryFields.push({ label: 'Log Entries', value: String(recordCount) });
    } else if (extension === '.xml') {
      detectedFormat = 'XML Markup';
      recordCount = lines.length;
    } else {
      detectedFormat = extension === '.md' ? 'Markdown Dossier' : 'Plain Text Report';
      recordCount = lineCount;
    }
  }

  summaryFields.push({ label: 'Entropy', value: `${entropyBits} bits/B` });
  summaryFields.push({ label: 'Printable ASCII', value: `${Math.round(printableRatio * 100)}%` });

  return {
    extension: extension || '(none)',
    mime_category: mimeCategory,
    byte_size: byteSize,
    is_text: isText,
    detected_format: detectedFormat,
    line_count: lineCount,
    record_count: recordCount,
    image_width: imageWidth,
    image_height: imageHeight,
    printable_ratio: printableRatio,
    entropy_bits: entropyBits,
    summary_fields: summaryFields,
  };
}
