'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bot, Cpu, Download, RotateCcw, Save, Terminal } from 'lucide-react';
import { apiDownloadExecutable, apiFetch } from '@/lib/api-client';
import { hasRolePermission } from '@/lib/validation';
import type { OperatorRole } from '@/types/sentinel';

interface SettingsViewProps {
  operatorRole: OperatorRole;
}

export default function SettingsView({ operatorRole }: SettingsViewProps) {
  const isAdmin = hasRolePermission(operatorRole, 'admin');

  const [banner, setBanner] = useState('');
  const [maxUploadMb, setMaxUploadMb] = useState('5');
  const [rateLimitRpm, setRateLimitRpm] = useState('600');
  const [cppEnabled, setCppEnabled] = useState('true');
  const [jarvisProvider, setJarvisProvider] = useState<'gemini' | 'offline'>('gemini');
  const [jarvisModel, setJarvisModel] = useState('gemini-4-hydrogen');
  const [serverKeyConfigured, setServerKeyConfigured] = useState(false);
  const [savingAi, setSavingAi] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [downloadingExe, setDownloadingExe] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  const loadSettings = useCallback(async () => {
    try {
      const settingsRes = await apiFetch<{
        settings: Record<string, string>;
        server_gemini_key_configured?: boolean;
      }>('/api/settings');
      setBanner(settingsRes.settings.classification_banner || '');
      setMaxUploadMb(settingsRes.settings.max_upload_mb || '5');
      setRateLimitRpm(settingsRes.settings.rate_limit_rpm || '600');
      setCppEnabled(settingsRes.settings.cpp_engine_enabled || 'true');
      setJarvisProvider(settingsRes.settings.jarvis_provider === 'offline' ? 'offline' : 'gemini');
      setJarvisModel(settingsRes.settings.jarvis_model || 'gemini-4-hydrogen');
      setServerKeyConfigured(Boolean(settingsRes.server_gemini_key_configured));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadSettings();
    });
    return () => {
      active = false;
    };
  }, [loadSettings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setStatusMsg('');
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          classification_banner: banner,
          max_upload_mb: maxUploadMb,
          rate_limit_rpm: rateLimitRpm,
          cpp_engine_enabled: cppEnabled,
        }),
      });
      setStatusMsg('Workstation policy settings saved in memory.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  }

  async function handleSaveAiConfig(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setStatusMsg('');
    setSavingAi(true);
    try {
      const res = await apiFetch<{ server_gemini_key_configured?: boolean }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          jarvis_provider: jarvisProvider,
          jarvis_model: jarvisModel,
        }),
      });
      setServerKeyConfigured(Boolean(res.server_gemini_key_configured));
      setStatusMsg(
        `JARVIS AI configuration updated (${jarvisProvider === 'gemini' ? `Gemini · ${jarvisModel}` : 'Offline Local Mode'}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update AI provider configuration.');
    } finally {
      setSavingAi(false);
    }
  }

  async function handleResetMemory() {
    setError('');
    setStatusMsg('');
    setResetting(true);
    try {
      const res = await apiFetch<{
        settings: Record<string, string>;
        server_gemini_key_configured?: boolean;
      }>('/api/settings', {
        method: 'POST',
        body: JSON.stringify({ action: 'reset' }),
      });
      setBanner(res.settings.classification_banner || '');
      setMaxUploadMb(res.settings.max_upload_mb || '5');
      setRateLimitRpm(res.settings.rate_limit_rpm || '600');
      setCppEnabled(res.settings.cpp_engine_enabled || 'true');
      setJarvisProvider(res.settings.jarvis_provider === 'offline' ? 'offline' : 'gemini');
      setJarvisModel(res.settings.jarvis_model || 'gemini-4-hydrogen');
      setServerKeyConfigured(Boolean(res.server_gemini_key_configured));
      setStatusMsg('Cleared all in-memory workspace records (0 active records).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset in-memory session.');
    } finally {
      setResetting(false);
    }
  }

  async function handleDownloadWindowsExe() {
    setError('');
    setDownloadingExe(true);
    try {
      const sizeBytes = await apiDownloadExecutable(
        '/api/downloads/windows-exe',
        'covenant_cyber_x64.exe'
      );
      setStatusMsg(
        `Verified and downloaded Windows PE32+ executable (covenant_cyber_x64.exe, ${sizeBytes} bytes).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download .exe package.');
    } finally {
      setDownloadingExe(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="border-b border-cyan-500/20 pb-2">
        <h2 className="font-display text-sm font-semibold text-slate-100">
          System Settings &amp; Windows Executable
        </h2>
        <p className="font-mono text-[11px] text-slate-400">
          Single-user in-memory session controls, PE32+ Windows .exe client download, and C++20 engine policy
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-[2px] border border-rose-500/40 bg-rose-950/30 p-2.5 font-mono text-xs text-rose-300">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-[2px] border border-emerald-500/40 bg-emerald-950/25 p-2.5 font-mono text-xs text-emerald-200">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* In-Memory Solo Session Panel */}
        <section className="rounded-[2px] border border-cyan-500/30 bg-[#080E16] p-3.5 space-y-3">
          <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
            <div className="flex items-center gap-2 text-cyan-300">
              <Cpu className="h-4 w-4" />
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider">
                In-Memory Solo Session (Zero Database)
              </h3>
            </div>
            <span className="font-mono text-[10px] font-semibold text-emerald-400">
              ACTIVE
            </span>
          </div>

          <div className="space-y-2 font-mono text-[11px]">
            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2">
                <div className="text-slate-500">DATABASE ENGINE</div>
                <div className="text-emerald-400">None (In-Memory RAM)</div>
              </div>
              <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2">
                <div className="text-slate-500">ACCESS MODEL</div>
                <div className="text-cyan-300">Single-User · No Accounts</div>
              </div>
              <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2">
                <div className="text-slate-500">EVIDENCE BUFFERING</div>
                <div className="text-slate-200">Transient RAM + SHA-256</div>
              </div>
              <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2">
                <div className="text-slate-500">DISK STATE</div>
                <div className="text-emerald-400">Zero Persistent DB Files</div>
              </div>
            </div>

            <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2.5 text-[11px] text-slate-300">
              All cases, personnel profiles, relationship graphs, uploaded files, and reports stay
              strictly in server process memory during this session. No login, account registration,
              or external database is used.
            </div>

            {isAdmin && (
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetMemory}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-[2px] border border-cyan-400/50 bg-cyan-600/25 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/35 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>
                  {resetting ? 'Clearing Workspace...' : 'Clear All In-Memory Workspace Data'}
                </span>
              </button>
            )}
          </div>
        </section>

        {/* Windows .exe Desktop App Panel */}
        <section className="rounded-[2px] border border-emerald-500/30 bg-[#080E16] p-3.5 space-y-3">
          <div className="flex items-center gap-2 border-b border-emerald-500/20 pb-2 text-emerald-300">
            <Terminal className="h-4 w-4" />
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider">
              Windows Desktop App (.exe)
            </h3>
          </div>

          <div className="space-y-2 font-mono text-[11px] text-slate-300">
            <p className="font-sans text-xs text-slate-300">
              Download the native 64-bit Windows GUI desktop executable (
              <span className="font-mono text-emerald-300">covenant_cyber_x64.exe</span>) — no
              console window. Opens the full Covenant-Cyber workstation in a dedicated frameless
              Windows app window via Edge App Mode. For a fully offline bundled binary on Windows,
              run the Electron packager in <span className="font-mono text-cyan-300">desktop/</span>.
            </p>
            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2">
                <div className="text-slate-500">Binary Format</div>
                <div className="text-slate-100">Windows PE32+ (AMD64 x86-64)</div>
              </div>
              <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2">
                <div className="text-slate-500">Subsystem</div>
                <div className="text-emerald-300">Windows GUI (No Console)</div>
              </div>
              <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2">
                <div className="text-slate-500">Imports</div>
                <div className="text-cyan-300">kernel32.dll + shell32.dll</div>
              </div>
              <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2">
                <div className="text-slate-500">Offline Packaging</div>
                <div className="text-emerald-400">desktop/ Electron Win Build</div>
              </div>
            </div>
            <button
              type="button"
              disabled={downloadingExe}
              onClick={handleDownloadWindowsExe}
              className="inline-flex w-full items-center justify-center gap-2 rounded-[2px] border border-emerald-400/50 bg-emerald-600/25 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/35 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {downloadingExe
                  ? 'Verifying & Downloading .exe...'
                  : 'Download covenant_cyber_x64.exe'}
              </span>
            </button>
          </div>
        </section>

        {/* Workstation Policy */}
        <section className="rounded-[2px] border border-cyan-500/25 bg-[#080E16] p-3.5">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-cyan-300">
            Workstation Policy
          </h3>
          <form onSubmit={handleSave} className="mt-2.5 space-y-2.5">
            <div>
              <label className="mb-1 block font-mono text-[11px] text-slate-300">
                Workstation Notice Banner
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={banner}
                onChange={(e) => setBanner(e.target.value)}
                className="w-full rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-2.5 py-1.5 text-xs text-slate-100 disabled:opacity-60"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block font-mono text-[11px] text-slate-300">
                  Max Evidence Upload (MB)
                </label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  disabled={!isAdmin}
                  value={maxUploadMb}
                  onChange={(e) => setMaxUploadMb(e.target.value)}
                  className="w-full rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-2.5 py-1.5 font-mono text-xs text-slate-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[11px] text-slate-300">
                  API Rate Limit (req/min)
                </label>
                <input
                  type="number"
                  min="30"
                  max="600"
                  disabled={!isAdmin}
                  value={rateLimitRpm}
                  onChange={(e) => setRateLimitRpm(e.target.value)}
                  className="w-full rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-2.5 py-1.5 font-mono text-xs text-slate-100 disabled:opacity-60"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-mono text-[11px] text-slate-300">
                SENTINEL CORE C++20 Engine Integration
              </label>
              <select
                disabled={!isAdmin}
                value={cppEnabled}
                onChange={(e) => setCppEnabled(e.target.value)}
                className="w-full rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-2.5 py-1.5 text-xs text-slate-100 disabled:opacity-60"
              >
                <option value="true">Enabled (Native C++20 Subprocess)</option>
                <option value="false">Disabled</option>
              </select>
            </div>
            {isAdmin && (
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-cyan-400/50 bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Policy Settings</span>
              </button>
            )}
          </form>
        </section>

        {/* JARVIS AI Provider & Model Settings */}
        <section className="rounded-[2px] border border-cyan-500/30 bg-[#080E16] p-3.5 space-y-3 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-500/20 pb-2">
            <div className="flex items-center gap-2 text-cyan-300">
              <Bot className="h-4 w-4" />
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider">
                JARVIS AI Intelligence Configuration
              </h3>
            </div>
            <span
              className={`font-mono text-[10px] font-semibold ${
                jarvisProvider === 'gemini' && serverKeyConfigured
                  ? 'text-emerald-400'
                  : 'text-amber-300'
              }`}
            >
              {jarvisProvider === 'offline'
                ? 'OFFLINE LOCAL MODE SELECTED'
                : serverKeyConfigured
                ? 'SERVER GEMINI KEY DETECTED'
                : 'SERVER KEY UNSET · FALLBACK TO OFFLINE MODE'}
            </span>
          </div>

          <form onSubmit={handleSaveAiConfig} className="grid grid-cols-1 gap-3 md:grid-cols-3 items-end">
            <div>
              <label
                htmlFor="jarvis-provider-select"
                className="mb-1 block font-mono text-[11px] text-slate-300"
              >
                AI Provider Mode
              </label>
              <select
                id="jarvis-provider-select"
                disabled={!isAdmin}
                value={jarvisProvider}
                onChange={(e) => setJarvisProvider(e.target.value === 'offline' ? 'offline' : 'gemini')}
                className="w-full rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-2.5 py-1.5 text-xs text-slate-100 disabled:opacity-60"
              >
                <option value="gemini">Google Gemini (Server-Side API)</option>
                <option value="offline">Offline Local Mode (Deterministic)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="jarvis-model-select"
                className="mb-1 block font-mono text-[11px] text-slate-300"
              >
                Gemini Model Alias
              </label>
              <select
                id="jarvis-model-select"
                disabled={!isAdmin || jarvisProvider === 'offline'}
                value={jarvisModel}
                onChange={(e) => setJarvisModel(e.target.value)}
                className="w-full rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-2.5 py-1.5 font-mono text-xs text-slate-100 disabled:opacity-60"
              >
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (Balanced Default)</option>
                <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Fast Triage)</option>
              </select>
            </div>

            <div>
              <button
                type="submit"
                disabled={!isAdmin || savingAi}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-[2px] border border-cyan-400/50 bg-cyan-600/30 px-4 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/40 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingAi ? 'Applying...' : 'Apply AI Provider Settings'}</span>
              </button>
            </div>
          </form>

          <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2.5 font-mono text-[11px] text-slate-300">
            <div>
              <strong className="text-slate-100">Server Secret Security:</strong> Gemini API calls
              execute exclusively via server routes using{' '}
              <span className="text-cyan-300">process.env.GEMINI_API_KEY</span>. Configure your key
              in the AI Studio <span className="text-emerald-300">Secrets</span> panel; no raw keys
              are ever stored or entered in browser forms. When unavailable, JARVIS seamlessly routes
              queries through its Offline Local Mode analyzer.
            </div>
          </div>
        </section>

        {/* Architecture & Lawful Use Posture */}
        <section className="rounded-[2px] border border-cyan-500/25 bg-[#080E16] p-3.5 space-y-2 text-xs">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-cyan-300">
            Architecture &amp; Lawful Use Posture
          </h3>
          <div className="rounded-[2px] border border-cyan-500/15 bg-[#04070B] p-2.5 text-[11px] text-slate-300 space-y-1.5">
            <div>
              <strong className="text-slate-100">Storage Architecture:</strong> Ephemeral RAM
              singleton (<span className="font-mono text-cyan-300">No SQLite / No Appwrite</span>) —
              zero database files or external DB services.
            </div>
            <div>
              <strong className="text-slate-100">Single-User Mode:</strong> Immediate access without
              accounts, user tables, passwords, or session login barriers.
            </div>
            <div>
              <strong className="text-slate-100">Evidence Integrity:</strong> SHA-256 digests and
              file metadata extracted directly from in-memory file buffers via C++20 &amp; Node crypto.
            </div>
            <div>
              <strong className="text-slate-100">Lawful Use Boundary:</strong> Fictional training
              dossiers only; no covert surveillance or automated real-person profiling.
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
