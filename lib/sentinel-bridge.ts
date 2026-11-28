import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { GraphAnalysisPayload, RelationshipRecord } from '@/types/sentinel';

const execFileAsync = promisify(execFile);

function getCliPath(): string {
  return path.resolve(process.cwd(), 'core', 'build', 'sentinel_core_cli');
}

export async function probeSentinelCore(): Promise<{
  available: boolean;
  detail: string;
  latency_ms: number;
}> {
  const cli = getCliPath();
  const started = Date.now();
  if (!fs.existsSync(cli)) {
    return {
      available: false,
      detail: 'SENTINEL CORE binary not compiled at core/build/sentinel_core_cli',
      latency_ms: Date.now() - started,
    };
  }
  try {
    const { stdout } = await execFileAsync(cli, ['health'], { timeout: 3000 });
    const parsed = JSON.parse(stdout.trim());
    return {
      available: parsed.status === 'Nominal',
      detail: `${parsed.engine} (${parsed.std}) — ${parsed.status}`,
      latency_ms: Date.now() - started,
    };
  } catch (err) {
    return {
      available: false,
      detail: err instanceof Error ? err.message : 'C++20 engine execution failed',
      latency_ms: Date.now() - started,
    };
  }
}

export async function verifyFileWithCppCore(
  filePath: string,
  expectedSha256: string
): Promise<{ usedCpp: boolean; verified: boolean; actualSha256: string }> {
  const cli = getCliPath();
  if (!fs.existsSync(cli)) {
    throw new Error('SENTINEL CORE C++20 binary unavailable');
  }
  const { stdout } = await execFileAsync(cli, ['verify-file', filePath, expectedSha256], {
    timeout: 5000,
  });
  const parsed = JSON.parse(stdout.trim());
  return {
    usedCpp: true,
    verified: Boolean(parsed.verified),
    actualSha256: String(parsed.actual_sha256 || ''),
  };
}

export async function analyzeGraphWithCppCore(
  nodeIds: string[],
  relationships: RelationshipRecord[],
  pathStart?: string,
  pathEnd?: string
): Promise<GraphAnalysisPayload> {
  const cli = getCliPath();
  if (!fs.existsSync(cli)) {
    throw new Error('SENTINEL CORE C++20 binary unavailable');
  }

  const lines: string[] = [];
  if (pathStart && pathEnd) {
    lines.push(`PATH ${pathStart.replace(/\s+/g, '_')} ${pathEnd.replace(/\s+/g, '_')}`);
  }
  for (const id of nodeIds) {
    lines.push(`NODE ${id.replace(/\s+/g, '_')}`);
  }
  for (const rel of relationships) {
    const src = rel.source_entity_id.replace(/\s+/g, '_');
    const dst = rel.target_entity_id.replace(/\s+/g, '_');
    const rt = rel.relation_type.replace(/\s+/g, '_') || 'linked';
    lines.push(`EDGE ${src} ${dst} ${rel.weight || 1.0} ${rt}`);
  }

  return await new Promise<GraphAnalysisPayload>((resolve, reject) => {
    const child = execFile(cli, ['graph'], { timeout: 5000 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr || err.message));
        return;
      }
      try {
        resolve(JSON.parse(stdout.trim()) as GraphAnalysisPayload);
      } catch (parseErr) {
        reject(parseErr);
      }
    });
    child.stdin?.write(lines.join('\n') + '\n');
    child.stdin?.end();
  });
}

export async function analyzeTimelineWithCppCore(epochSeconds: number[]): Promise<{
  engine: string;
  event_count: number;
  total_span_sec: number;
  mean_interval_sec: number;
  max_gap_sec: number;
  burst_clusters: number;
}> {
  const cli = getCliPath();
  if (!fs.existsSync(cli)) {
    throw new Error('SENTINEL CORE C++20 binary unavailable');
  }

  return await new Promise((resolve, reject) => {
    const child = execFile(cli, ['timeline'], { timeout: 4000 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr || err.message));
        return;
      }
      try {
        resolve(JSON.parse(stdout.trim()));
      } catch (parseErr) {
        reject(parseErr);
      }
    });
    child.stdin?.write(epochSeconds.join('\n') + '\n');
    child.stdin?.end();
  });
}
