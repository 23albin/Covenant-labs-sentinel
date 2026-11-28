export const ALLOWED_JARVIS_PROVIDERS = new Set(['gemini', 'offline']);

export const ALLOWED_JARVIS_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

export const JARVIS_AVAILABLE_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Fast, balanced analytical reasoning and tool invocation (default)',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    description: 'Ultra-low-latency model for quick triage queries',
  },
];

export function isServerGeminiKeyConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY ?? '').trim();
  return key.length > 10 && key !== 'MY_GEMINI_API_KEY';
}
