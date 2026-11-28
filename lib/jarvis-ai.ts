import { GoogleGenAI, type Content } from '@google/genai';
import {
  isServerGeminiKeyConfigured,
  JARVIS_AVAILABLE_MODELS,
} from '@/lib/jarvis-config';
import { handleOfflineJarvisQuery } from '@/lib/jarvis-offline';
import {
  checkJarvisSecurityPolicy,
  executeJarvisTool,
  JARVIS_FUNCTION_DECLARATIONS,
} from '@/lib/jarvis-tools';
import { getStore } from '@/lib/store';
import type {
  JarvisMessage,
  JarvisPendingAction,
  JarvisToolTrace,
  OperatorRole,
} from '@/types/sentinel';

export { JARVIS_AVAILABLE_MODELS };

const JARVIS_SYSTEM_INSTRUCTION = `You are JARVIS — NEXUS SENTINEL ARTIFICIAL INTELLIGENCE ASSISTANT (Justified Analytical Response and Virtual Intelligence System) integrated into COVENANT-CYBER.

IDENTITY & TONE:
- Address the user respectfully as "operator".
- Tone: professional, highly intelligent, calm, composed, analytical, concise, and lightly witty without distraction.
- Keep responses scannable and well-structured without markdown bloat.

GROUNDING & INTEGRITY RULES (STRICT):
1. NEVER invent evidence, cases, indicators, SHA-256 hashes, timestamps, or findings.
2. ALWAYS call the provided backend inspection tools (find_cases, summarise_case, inspect_evidence, analyze_timeline, search_indicators, prepare_report_summary, get_system_telemetry) before answering questions about workstation records.
3. Explicitly distinguish confirmed facts retrieved from tools from analytical assumptions or missing information.
4. Cite exact internal references (e.g., NX-2026-001, IND-001, IR-2026-001, file names) when summarising records.
5. Never claim an action succeeded unless a tool or confirmed operator approval executed it.
6. If the operator asks to add a case note or create/save a draft report, invoke stage_case_write_action — do not claim it is saved yet, and instruct the operator to confirm using the confirmation control.
7. Strictly refuse terminal execution, arbitrary file access, evidence modification/deletion, or audit log modification.`;

export interface JarvisRunResult {
  content: string;
  mode: 'gemini' | 'offline';
  model: string;
  tool_traces: JarvisToolTrace[];
  citations: string[];
  pending_action?: JarvisPendingAction;
  error?: boolean;
}

export function getJarvisConfigFromStore(): {
  provider: 'gemini' | 'offline';
  model: string;
  serverKeyConfigured: boolean;
  effectiveMode: 'gemini' | 'offline';
} {
  const store = getStore();
  const providerSetting =
    store.settings.find((s) => s.key === 'jarvis_provider')?.value ?? 'gemini';
  const modelSetting =
    store.settings.find((s) => s.key === 'jarvis_model')?.value ?? 'gemini-4-hydrogen';

  const provider = providerSetting === 'offline' ? 'offline' : 'gemini';
  const model = JARVIS_AVAILABLE_MODELS.some((m) => m.id === modelSetting)
    ? modelSetting
    : 'gemini-4-hydrogen';
  const serverKeyConfigured = isServerGeminiKeyConfigured();
  const effectiveMode = provider === 'gemini' && serverKeyConfigured ? 'gemini' : 'offline';

  return { provider, model, serverKeyConfigured, effectiveMode };
}

export async function runJarvisAssistant(params: {
  message: string;
  history: JarvisMessage[];
  role: OperatorRole;
}): Promise<JarvisRunResult> {
  const cfg = getJarvisConfigFromStore();

  // Security boundary check prior to any AI invocation
  const policy = checkJarvisSecurityPolicy(params.message);
  if (!policy.allowed) {
    return {
      content: `Security Boundary Enforced: ${policy.reason}`,
      mode: cfg.effectiveMode,
      model: cfg.model,
      tool_traces: [{ tool: 'security_boundary', summary: 'Blocked prohibited instruction' }],
      citations: ['SECURITY_POLICY'],
      error: false,
    };
  }

  // Route to deterministic offline engine if provider is offline or server API key is not configured
  if (cfg.effectiveMode === 'offline') {
    const reason =
      cfg.provider === 'offline'
        ? 'Provider set to Offline in Settings'
        : 'Server GEMINI_API_KEY not configured in Settings > Secrets';
    const off = await handleOfflineJarvisQuery(params.message, params.role, reason);
    return {
      ...off,
      mode: 'offline',
      model: 'local-deterministic',
    };
  }

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const recentTurns = params.history.slice(-8).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  })) satisfies Content[];

  async function invokeWithModel(targetModel: string): Promise<JarvisRunResult> {
    const contents: Content[] = [
      ...recentTurns,
      { role: 'user', parts: [{ text: params.message }] },
    ];
    const traces: JarvisToolTrace[] = [];
    const citations = new Set<string>();
    let stagedPendingAction: JarvisPendingAction | undefined;

    for (let step = 0; step < 4; step += 1) {
      const response = await Promise.race([
        ai.models.generateContent({
          model: targetModel,
          contents,
          config: {
            systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
            tools: [{ functionDeclarations: JARVIS_FUNCTION_DECLARATIONS }],
          },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('504 Request timed out after 15s')), 15000)
        ),
      ]);

      const candidateContent = response.candidates?.[0]?.content;
      const functionCalls = response.functionCalls;

      if (functionCalls && functionCalls.length > 0 && candidateContent) {
        contents.push(candidateContent);
        const responseParts = [];

        for (const call of functionCalls) {
          const toolName = call.name ?? 'unknown';
          const toolArgs = (call.args ?? {}) as Record<string, unknown>;
          const outcome = await executeJarvisTool(toolName, toolArgs, params.role);
          traces.push(outcome.trace);
          for (const c of outcome.citations) citations.add(c);
          if (outcome.pendingAction) {
            stagedPendingAction = outcome.pendingAction;
          }

          responseParts.push({
            functionResponse: {
              id: call.id,
              name: toolName,
              response: { output: outcome.result },
            },
          });
        }

        contents.push({ role: 'user', parts: responseParts });
        continue;
      }

      const replyText = (response.text ?? '').trim();
      return {
        content:
          replyText ||
          'Inspection completed, though no textual summary was emitted. Please refine your query, operator.',
        mode: 'gemini',
        model: targetModel,
        tool_traces: traces,
        citations: Array.from(citations),
        pending_action: stagedPendingAction,
      };
    }

    return {
      content:
        'Analytical tool sequence reached the maximum step threshold. Please specify a narrower case or evidence reference, operator.',
      mode: 'gemini',
      model: targetModel,
      tool_traces: traces,
      citations: Array.from(citations),
      pending_action: stagedPendingAction,
    };
  }

  try {
    return await invokeWithModel(cfg.model);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Upstream AI provider error';
    const isTransientCapacity =
      errMsg.includes('503') ||
      errMsg.includes('UNAVAILABLE') ||
      errMsg.includes('504') ||
      errMsg.includes('429');

    if (isTransientCapacity && cfg.model !== 'gemini-3.1-flash-lite') {
      try {
        return await invokeWithModel('gemini-3.1-flash-lite');
      } catch {
        // Fall through to deterministic offline fallback below
      }
    }

    if (isTransientCapacity) {
      const off = await handleOfflineJarvisQuery(
        params.message,
        params.role,
        `${cfg.model} temporarily busy (503) — answered locally`
      );
      return {
        ...off,
        mode: 'offline',
        model: 'local-deterministic',
      };
    }

    return {
      content: `AI provider request encountered an error (${errMsg}). Check GEMINI_API_KEY in Settings > Secrets or switch JARVIS to Offline Local Mode in System Settings.`,
      mode: 'gemini',
      model: cfg.model,
      tool_traces: [],
      citations: [],
      error: true,
    };
  }
}
