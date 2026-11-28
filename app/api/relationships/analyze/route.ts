import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { analyzeGraphWithCppCore } from '@/lib/sentinel-bridge';
import { getStore } from '@/lib/store';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req, 'read');
  if ('error' in auth) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    case_id?: string;
    path_start?: string;
    path_end?: string;
  };

  const store = getStore();
  const entities = body.case_id
    ? store.entities.filter((e) => e.case_id === body.case_id)
    : store.entities;

  const relationships = body.case_id
    ? store.relationships.filter((r) => r.case_id === body.case_id)
    : store.relationships;

  const nodeIds = Array.from(
    new Set([
      ...entities.map((e) => e.id),
      ...relationships.flatMap((r) => [r.source_entity_id, r.target_entity_id]),
    ])
  );

  try {
    const analysis = await analyzeGraphWithCppCore(
      nodeIds,
      relationships,
      body.path_start,
      body.path_end
    );

    writeAuditLog({
      operator: auth.operator,
      action: 'CPP_GRAPH_ANALYSIS',
      resource_type: 'GRAPH',
      resource_id: body.case_id || 'global',
      details: `Executed SENTINEL CORE C++20 graph analysis (${analysis.node_count} nodes, ${analysis.edge_count} edges, components=${analysis.connected_components})`,
    });

    return NextResponse.json({ analysis });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'C++20 graph analysis failed.' },
      { status: 500 }
    );
  }
}
