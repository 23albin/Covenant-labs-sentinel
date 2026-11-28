'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Cpu,
  Eraser,
  Mic,
  MicOff,
  Send,
  Settings,
  ShieldAlert,
  Terminal,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import type {
  JarvisAssistantState,
  JarvisMessage,
  JarvisStatusPayload,
  NavSection,
} from '@/types/sentinel';

interface SpeechRecognitionResultItem {
  0: { transcript: string };
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultItem;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface JarvisViewProps {
  onNavigate?: (section: NavSection) => void;
}

const QUICK_PROMPTS = [
  'Show me all open cases.',
  'How many evidence items have passed integrity verification?',
  'Search all registered indicators.',
  'Generate a summary of the investigation timeline.',
  'Show me the latest audit events.',
  'Check whether a backup exists.',
  'Check database and system status.',
  'Explain what SHA-256 means.',
];

const STATE_STYLES: Record<
  JarvisAssistantState,
  { badge: string; ringColor: string; label: string }
> = {
  STANDBY: {
    badge: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
    ringColor: 'rgba(34, 211, 238, 0.72)',
    label: 'STANDBY',
  },
  LISTENING: {
    badge: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
    ringColor: 'rgba(16, 185, 129, 0.9)',
    label: 'LISTENING',
  },
  THINKING: {
    badge: 'border-amber-400/50 bg-amber-500/15 text-amber-300',
    ringColor: 'rgba(245, 158, 11, 0.85)',
    label: 'THINKING',
  },
  ANALYSING: {
    badge: 'border-teal-400/50 bg-teal-500/15 text-teal-300',
    ringColor: 'rgba(45, 212, 191, 0.9)',
    label: 'ANALYSING',
  },
  RESPONDING: {
    badge: 'border-cyan-300/60 bg-cyan-400/20 text-cyan-200',
    ringColor: 'rgba(103, 232, 249, 0.95)',
    label: 'RESPONDING',
  },
  ERROR: {
    badge: 'border-rose-500/60 bg-rose-500/15 text-rose-300',
    ringColor: 'rgba(244, 63, 94, 0.9)',
    label: 'ERROR',
  },
};

export default function JarvisView({ onNavigate }: JarvisViewProps) {
  const [messages, setMessages] = useState<JarvisMessage[]>([]);
  const [status, setStatus] = useState<JarvisStatusPayload | null>(null);
  const [assistantState, setAssistantState] = useState<JarvisAssistantState>('STANDBY');
  const [input, setInput] = useState('');
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [sending, setSending] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState('');
  const [voiceNotice, setVoiceNotice] = useState('');

  // Optional Voice controls (strictly user-activated, never background/secret recording)
  const [micActive, setMicActive] = useState(false);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(false);
  const [voiceVolume, setVoiceVolume] = useState(0.8);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const stateRef = useRef<JarvisAssistantState>('STANDBY');

  useEffect(() => {
    stateRef.current = assistantState;
  }, [assistantState]);

  const stopMicResources = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if already ended
      }
      recognitionRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setMicActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopMicResources();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopMicResources]);

  const loadJarvis = useCallback(async () => {
    setLoadingInitial(true);
    setErrorBanner('');
    try {
      const res = await apiFetch<{
        status: JarvisStatusPayload;
        messages: JarvisMessage[];
      }>('/api/jarvis');
      setStatus(res.status);
      setMessages(res.messages);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to reach JARVIS telemetry.');
      setAssistantState('ERROR');
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadJarvis();
    });
    return () => {
      active = false;
    };
  }, [loadJarvis]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  // Real-time Audio Waveform Canvas Renderer (Web Audio Analyser when mic is active, calm telemetry pulse otherwise)
  useEffect(() => {
    let rafId = 0;
    let phase = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const bars = 40;
      const barWidth = Math.max(2, Math.floor(w / bars) - 2);
      const gap = (w - bars * barWidth) / Math.max(1, bars - 1);
      const curState = stateRef.current;

      const freqData = analyserRef.current
        ? new Uint8Array(analyserRef.current.frequencyBinCount)
        : null;
      if (analyserRef.current && freqData) {
        analyserRef.current.getByteFrequencyData(freqData);
      }

      phase +=
        curState === 'THINKING' || curState === 'ANALYSING'
          ? 0.14
          : curState === 'RESPONDING' || curState === 'LISTENING'
          ? 0.11
          : 0.03;

      for (let i = 0; i < bars; i += 1) {
        let amplitude = 0.08;
        if (freqData && curState === 'LISTENING') {
          const binIdx = Math.min(freqData.length - 1, Math.floor((i / bars) * freqData.length * 0.6));
          amplitude = Math.max(0.08, freqData[binIdx] / 255);
        } else if (curState === 'RESPONDING') {
          amplitude =
            0.25 +
            Math.abs(Math.sin(phase * 1.4 + i * 0.45)) * 0.55 +
            Math.abs(Math.cos(phase * 0.9 - i * 0.2)) * 0.15;
        } else if (curState === 'THINKING' || curState === 'ANALYSING') {
          const sweep = Math.exp(-Math.pow((i - ((phase * 6) % bars)) / 4.5, 2));
          amplitude = 0.14 + sweep * 0.65;
        } else if (curState === 'LISTENING') {
          amplitude = 0.2 + Math.abs(Math.sin(phase + i * 0.35)) * 0.35;
        } else if (curState === 'ERROR') {
          amplitude = i % 4 === 0 ? 0.5 : 0.09;
        } else {
          amplitude = 0.08 + Math.abs(Math.sin(phase + i * 0.25)) * 0.08;
        }

        const barH = Math.max(3, Math.round(amplitude * (h - 6)));
        const x = i * (barWidth + gap);
        const y = Math.round((h - barH) / 2);

        ctx.fillStyle =
          curState === 'ERROR'
            ? 'rgba(244, 63, 94, 0.85)'
            : curState === 'LISTENING'
            ? 'rgba(16, 185, 129, 0.85)'
            : curState === 'THINKING'
            ? 'rgba(245, 158, 11, 0.85)'
            : 'rgba(34, 211, 238, 0.82)';

        ctx.fillRect(x, y, barWidth, barH);
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const speakResponse = useCallback(
    (text: string) => {
      if (!voiceOutputEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setAssistantState('STANDBY');
        return;
      }

      window.speechSynthesis.cancel();
      const cleaned = text.replace(/\[Offline Local Mode[^\]]*\]\s*/i, '').slice(0, 900);
      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.volume = voiceVolume;
      utterance.rate = 1.02;
      utterance.pitch = 0.96;

      utterance.onstart = () => setAssistantState('RESPONDING');
      utterance.onend = () => setAssistantState('STANDBY');
      utterance.onerror = () => setAssistantState('STANDBY');

      setAssistantState('RESPONDING');
      window.speechSynthesis.speak(utterance);
    },
    [voiceOutputEnabled, voiceVolume]
  );

  const sendMessage = useCallback(
    async (textOverride?: string) => {
      const trimmed = (textOverride ?? input).trim();
      if (!trimmed || sending) return;

      if (!textOverride) setInput('');
      setSending(true);
      setErrorBanner('');
      setAssistantState('THINKING');

      const optimisticUser: JarvisMessage = {
        id: `temp-${Date.now()}`,
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
        mode: status?.effective_mode ?? 'offline',
      };
      setMessages((prev) => [...prev, optimisticUser]);

      const analysingTimer = setTimeout(() => {
        setAssistantState((cur) => (cur === 'THINKING' ? 'ANALYSING' : cur));
      }, 320);

      try {
        const res = await apiFetch<{
          userMessage: JarvisMessage;
          assistantMessage: JarvisMessage;
          status: JarvisStatusPayload;
        }>('/api/jarvis', {
          method: 'POST',
          body: JSON.stringify({ message: trimmed }),
        });

        clearTimeout(analysingTimer);
        setStatus(res.status);
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== optimisticUser.id),
          res.userMessage,
          res.assistantMessage,
        ]);

        if (res.assistantMessage.error) {
          setAssistantState('ERROR');
        } else if (voiceOutputEnabled) {
          speakResponse(res.assistantMessage.content);
        } else {
          setAssistantState('RESPONDING');
          setTimeout(() => {
            setAssistantState((cur) => (cur === 'RESPONDING' ? 'STANDBY' : cur));
          }, 900);
        }
      } catch (err) {
        clearTimeout(analysingTimer);
        const msg = err instanceof Error ? err.message : 'JARVIS communication error.';
        setErrorBanner(msg);
        setAssistantState('ERROR');
        setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      } finally {
        setSending(false);
      }
    },
    [input, sending, status?.effective_mode, voiceOutputEnabled, speakResponse]
  );

  async function handleConfirmAction(actionId: string, approved: boolean) {
    setConfirmingId(actionId);
    setErrorBanner('');
    setAssistantState('ANALYSING');
    try {
      const res = await apiFetch<{
        ok: boolean;
        message: string;
        messages: JarvisMessage[];
      }>('/api/jarvis/confirm', {
        method: 'POST',
        body: JSON.stringify({ action_id: actionId, approved }),
      });
      setMessages(res.messages);
      if (voiceOutputEnabled) {
        speakResponse(res.message);
      } else {
        setAssistantState('STANDBY');
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Action confirmation failed.');
      setAssistantState('ERROR');
    } finally {
      setConfirmingId(null);
    }
  }

  async function handleClearConversation() {
    setErrorBanner('');
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    try {
      const res = await apiFetch<{
        messages: JarvisMessage[];
        status: JarvisStatusPayload;
      }>('/api/jarvis', { method: 'DELETE' });
      setMessages(res.messages);
      setStatus(res.status);
      setAssistantState('STANDBY');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to clear conversation.');
    }
  }

  async function handleToggleMicrophone() {
    setVoiceNotice('');
    if (micActive) {
      stopMicResources();
      setAssistantState('STANDBY');
      return;
    }

    if (typeof window === 'undefined') return;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceNotice(
        'Browser speech-to-text is unavailable in this environment. You may type commands directly below.'
      );
      return;
    }

    try {
      // Request explicit microphone permission strictly on user button click
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        const AudioCtx = window.AudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          src.connect(analyser);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
        }
      }

      const recognition = new SpeechRec();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onresult = (event) => {
        let transcript = '';
        let isFinal = false;
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += event.results[i][0].transcript;
          if (event.results[i].isFinal) isFinal = true;
        }
        setInput(transcript);
        if (isFinal && transcript.trim()) {
          stopMicResources();
          void sendMessage(transcript.trim());
        }
      };

      recognition.onerror = (ev) => {
        setVoiceNotice(`Microphone input stopped: ${ev.error}.`);
        stopMicResources();
        setAssistantState('STANDBY');
      };

      recognition.onend = () => {
        stopMicResources();
        if (stateRef.current === 'LISTENING') {
          setAssistantState('STANDBY');
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      setMicActive(true);
      setAssistantState('LISTENING');
    } catch {
      stopMicResources();
      setVoiceNotice('Microphone permission was declined or no audio device is connected.');
      setAssistantState('STANDBY');
    }
  }

  function handleToggleVoiceOutput() {
    const next = !voiceOutputEnabled;
    setVoiceOutputEnabled(next);
    if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      if (assistantState === 'RESPONDING') setAssistantState('STANDBY');
    }
  }

  const stateMeta = STATE_STYLES[assistantState];
  const isGeminiOnline = status?.effective_mode === 'gemini';

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-12 min-h-[calc(100vh-4.6rem)]">
      {/* LEFT PANEL: Holographic AI Core, Waveform Visualiser & Voice Controls */}
      <section className="xl:col-span-5 flex flex-col justify-between rounded-[2px] border border-cyan-500/35 bg-[#060B12] p-4">
        <div className="flex items-center justify-between gap-2 border-b border-cyan-500/20 pb-2.5">
          <div className="min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-widest text-cyan-400">
              Justified Analytical Response &amp; Virtual Intelligence System
            </div>
            <h1 className="font-display text-sm font-bold tracking-wide text-slate-100 truncate">
              JARVIS — NEXUS SENTINEL AI CORE
            </h1>
          </div>
          <span
            data-testid="jarvis-state-badge"
            className={`rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider shrink-0 ${stateMeta.badge}`}
          >
            {stateMeta.label}
          </span>
        </div>

        {/* Animated Cyan Holographic AI Core */}
        <div className="relative my-3 flex flex-col items-center justify-center">
          <div className="relative flex h-[248px] w-[248px] items-center justify-center">
            {/* Ambient Core Glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-4 rounded-full transition-all duration-300"
              style={{
                background: `radial-gradient(circle, ${stateMeta.ringColor.replace(
                  /[\d.]+\)$/,
                  '0.20)'
                )} 0%, rgba(6,11,18,0) 70%)`,
                transform:
                  assistantState === 'THINKING' || assistantState === 'RESPONDING'
                    ? 'scale(1.06)'
                    : 'scale(1)',
              }}
            />

            {/* Concentric Rotating Holographic Rings */}
            <svg
              aria-hidden="true"
              viewBox="0 0 260 260"
              className="h-full w-full"
            >
              {/* Outer segmented ring */}
              <g
                className={
                  assistantState === 'THINKING' || assistantState === 'ANALYSING'
                    ? 'origin-center animate-[spin_6s_linear_infinite]'
                    : 'origin-center animate-[spin_22s_linear_infinite]'
                }
              >
                <circle
                  cx="130"
                  cy="130"
                  r="116"
                  fill="none"
                  stroke={stateMeta.ringColor}
                  strokeWidth="1.5"
                  strokeDasharray="24 10 8 10 42 12"
                  strokeOpacity="0.65"
                />
                <circle
                  cx="130"
                  cy="130"
                  r="122"
                  fill="none"
                  stroke="#0e7490"
                  strokeWidth="1"
                  strokeDasharray="3 9"
                  strokeOpacity="0.45"
                />
              </g>

              {/* Middle counter-rotating holographic ring */}
              <g
                className={
                  assistantState === 'LISTENING' || assistantState === 'RESPONDING'
                    ? 'origin-center animate-[spin_7s_linear_infinite_reverse]'
                    : 'origin-center animate-[spin_15s_linear_infinite_reverse]'
                }
              >
                <circle
                  cx="130"
                  cy="130"
                  r="94"
                  fill="none"
                  stroke="#2dd4bf"
                  strokeWidth="2"
                  strokeDasharray="55 18 14 18"
                  strokeOpacity="0.72"
                />
                <circle
                  cx="130"
                  cy="130"
                  r="82"
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="1"
                  strokeDasharray="6 6"
                  strokeOpacity="0.45"
                />
              </g>

              {/* Inner orbital visualiser ring */}
              <g className="origin-center animate-[spin_10s_linear_infinite]">
                <circle
                  cx="130"
                  cy="130"
                  r="64"
                  fill="none"
                  stroke={stateMeta.ringColor}
                  strokeWidth="2.5"
                  strokeDasharray="28 12"
                  strokeOpacity="0.88"
                />
              </g>
            </svg>

            {/* Core Nucleus */}
            <div className="absolute flex h-[100px] w-[100px] flex-col items-center justify-center rounded-full border border-cyan-400/55 bg-[#040911]/95 shadow-[0_0_28px_rgba(34,211,238,0.28)]">
              <Bot className="h-7 w-7 text-cyan-300" />
              <span className="mt-1 font-mono text-[10px] font-bold tracking-widest text-cyan-200">
                J.A.R.V.I.S
              </span>
              <span className="font-mono text-[8px] text-slate-400">
                {isGeminiOnline ? status?.model : 'LOCAL CORE'}
              </span>
            </div>
          </div>

          {/* Audio Waveform Visualiser */}
          <div className="mt-2 w-full rounded-[2px] border border-cyan-500/25 bg-[#04070B] p-2">
            <div className="mb-1 flex items-center justify-between font-mono text-[9px] text-slate-400">
              <span className="flex items-center gap-1">
                <Activity className="h-3 w-3 text-cyan-400" />
                <span>VOICE &amp; COGNITIVE WAVEFORM</span>
              </span>
              <span className={micActive ? 'text-emerald-400' : 'text-slate-500'}>
                {micActive ? 'MIC STREAM LIVE' : voiceOutputEnabled ? 'TTS ARMED' : 'TEXT MODE'}
              </span>
            </div>
            <canvas
              ref={canvasRef}
              width={420}
              height={42}
              aria-label="JARVIS audio waveform visualiser"
              className="h-[42px] w-full"
            />
          </div>
        </div>

        {/* Voice Controls & AI Provider Readout */}
        <div className="space-y-2.5">
          {voiceNotice && (
            <div className="rounded-[2px] border border-amber-500/40 bg-amber-950/25 px-2.5 py-1.5 font-mono text-[10px] text-amber-300">
              {voiceNotice}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleToggleMicrophone}
              className={`inline-flex items-center justify-center gap-1.5 rounded-[2px] border px-3 py-2 font-mono text-[11px] font-semibold transition-colors whitespace-nowrap ${
                micActive
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-cyan-500/35 bg-[#08101A] text-slate-200 hover:border-cyan-400/60 hover:text-cyan-300'
              }`}
            >
              {micActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{micActive ? 'Stop Mic' : 'Voice Input (Mic)'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleVoiceOutput}
              className={`inline-flex items-center justify-center gap-1.5 rounded-[2px] border px-3 py-2 font-mono text-[11px] font-semibold transition-colors whitespace-nowrap ${
                voiceOutputEnabled
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                  : 'border-cyan-500/35 bg-[#08101A] text-slate-300 hover:border-cyan-400/60'
              }`}
            >
              {voiceOutputEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>{voiceOutputEnabled ? 'Voice Output: ON' : 'Voice Output: MUTE'}</span>
            </button>
          </div>

          <div className="flex items-center gap-3 rounded-[2px] border border-cyan-500/20 bg-[#04070B] px-3 py-1.5">
            <label
              htmlFor="jarvis-volume-slider"
              className="font-mono text-[10px] text-slate-400 whitespace-nowrap"
            >
              TTS Volume ({Math.round(voiceVolume * 100)}%)
            </label>
            <input
              id="jarvis-volume-slider"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={voiceVolume}
              onChange={(e) => setVoiceVolume(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer accent-cyan-400"
            />
          </div>

          {/* Grounded Corpus & Provider Snapshot */}
          <div className="rounded-[2px] border border-cyan-500/20 bg-[#04070B] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <Cpu className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                <span className="truncate text-slate-200">
                  {isGeminiOnline
                    ? `Gemini Active · ${status?.model}`
                    : status?.provider === 'offline'
                    ? 'Offline Local Mode (Selected)'
                    : 'Offline Local Mode (No Server API Key)'}
                </span>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:underline whitespace-nowrap shrink-0"
                >
                  <Settings className="h-3 w-3" />
                  <span>AI Settings</span>
                </button>
              )}
            </div>

            {status && (
              <div className="grid grid-cols-4 gap-1.5 border-t border-cyan-500/15 pt-2 font-mono text-[10px]">
                <div>
                  <div className="text-[9px] text-slate-500">OPEN CASES</div>
                  <div className="text-cyan-300 font-semibold">
                    {status.stats.open_cases}/{status.stats.total_cases}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-slate-500">EVIDENCE</div>
                  <div className="text-emerald-400 font-semibold">
                    {status.stats.verified_evidence}/{status.stats.total_evidence} OK
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-slate-500">INDICATORS</div>
                  <div className="text-amber-300 font-semibold">
                    {status.stats.total_indicators}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-slate-500">BACKUP</div>
                  <div className="text-rose-300 font-semibold">RAM ONLY</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* RIGHT PANEL: Conversation Interface, Quick Commands & Confirmation Controls */}
      <section className="xl:col-span-7 flex flex-col rounded-[2px] border border-cyan-500/35 bg-[#060B12]">
        <div className="flex items-center justify-between gap-2 border-b border-cyan-500/20 px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Terminal className="h-4 w-4 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-mono text-xs font-semibold tracking-wider text-slate-100 truncate">
                JARVIS — NEXUS SENTINEL ARTIFICIAL INTELLIGENCE ASSISTANT
              </h2>
              <p className="font-mono text-[10px] text-slate-400 truncate">
                Grounded to workstation cases, SHA-256 evidence, indicators, timeline &amp; reports
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClearConversation}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-cyan-500/30 bg-[#08101A] px-2.5 py-1 font-mono text-[10px] text-slate-300 hover:border-cyan-400/60 hover:text-cyan-200 whitespace-nowrap shrink-0"
          >
            <Eraser className="h-3 w-3" />
            <span>Clear Conversation</span>
          </button>
        </div>

        {errorBanner && (
          <div
            role="alert"
            className="mx-4 mt-2.5 flex items-center gap-2 rounded-[2px] border border-rose-500/50 bg-rose-950/35 px-3 py-2 font-mono text-[11px] text-rose-200"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{errorBanner}</span>
          </div>
        )}

        {/* Scrollable Conversation History */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 max-h-[540px]">
          {loadingInitial ? (
            <div className="space-y-2">
              <div className="h-14 animate-pulse rounded-[2px] border border-cyan-500/20 bg-[#080E16]" />
              <div className="h-14 animate-pulse rounded-[2px] border border-cyan-500/20 bg-[#080E16]" />
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const pending = msg.pending_action;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-[2px] border px-3.5 py-2.5 text-xs ${
                      isUser
                        ? 'border-cyan-400/45 bg-cyan-950/35 text-slate-100'
                        : msg.error
                        ? 'border-rose-500/45 bg-rose-950/25 text-rose-100'
                        : 'border-cyan-500/25 bg-[#080E16] text-slate-200'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-4 font-mono text-[9px] text-slate-400">
                      <span className={isUser ? 'text-cyan-300 font-semibold' : 'text-teal-300 font-semibold'}>
                        {isUser ? 'OPERATOR' : `JARVIS (${msg.mode === 'gemini' ? msg.model ?? 'GEMINI' : 'OFFLINE'})`}
                      </span>
                      <span>{msg.timestamp.slice(11, 19)}Z</span>
                    </div>

                    <div className="whitespace-pre-wrap leading-relaxed text-[12px]">
                      {msg.content}
                    </div>

                    {/* Tool Execution Trace */}
                    {msg.tool_traces && msg.tool_traces.length > 0 && (
                      <div className="mt-2 border-t border-cyan-500/15 pt-1.5 space-y-0.5 font-mono text-[10px] text-slate-400">
                        {msg.tool_traces.map((tr, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <span className="text-emerald-400">[{tr.tool}]</span>
                            <span className="truncate">{tr.summary}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Source Citations */}
                    {msg.citations && msg.citations.length > 0 && (
                      <div className="mt-1.5 font-mono text-[9px] text-cyan-400/80">
                        Refs: {msg.citations.join(' · ')}
                      </div>
                    )}

                    {/* Confirmation Prompt for Staged Write Actions */}
                    {pending && (
                      <div className="mt-2.5 rounded-[2px] border border-amber-400/45 bg-[#04070B] p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                          <span className="font-semibold text-amber-300">
                            CONFIRMATION REQUIRED · {pending.case_ref}
                          </span>
                          <span className="uppercase text-slate-400">{pending.status}</span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-200">
                          {pending.description}: <strong className="text-cyan-200">{pending.title}</strong>
                        </div>
                        <div className="rounded-[2px] border border-cyan-500/15 bg-[#080E16] p-2 text-[11px] text-slate-300">
                          {pending.payload.content}
                        </div>

                        {pending.status === 'pending' ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={confirmingId === pending.id}
                              onClick={() => handleConfirmAction(pending.id, true)}
                              className="inline-flex items-center gap-1.5 rounded-[2px] border border-emerald-400/50 bg-emerald-600/25 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/35 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Confirm Action</span>
                            </button>
                            <button
                              type="button"
                              disabled={confirmingId === pending.id}
                              onClick={() => handleConfirmAction(pending.id, false)}
                              className="inline-flex items-center gap-1.5 rounded-[2px] border border-rose-500/40 bg-rose-950/35 px-3 py-1 font-mono text-[11px] text-rose-200 hover:bg-rose-900/40 disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Cancel</span>
                            </button>
                          </div>
                        ) : (
                          <div className="font-mono text-[10px] text-emerald-300">
                            Action status: {pending.status.toUpperCase()}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-start">
              <div className="rounded-[2px] border border-cyan-500/30 bg-[#080E16] px-3.5 py-2 font-mono text-[11px] text-cyan-300">
                Inspecting NEXUS SENTINEL records...
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Example Analytical Prompts */}
        <div className="border-t border-cyan-500/15 bg-[#04070B] px-4 py-2">
          <div className="mb-1.5 font-mono text-[9px] uppercase tracking-wider text-slate-500">
            Example Operator Queries
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((promptText) => (
              <button
                key={promptText}
                type="button"
                disabled={sending}
                onClick={() => void sendMessage(promptText)}
                className="rounded-[2px] border border-cyan-500/25 bg-[#080E16] px-2 py-1 font-mono text-[10px] text-slate-300 hover:border-cyan-400/55 hover:text-cyan-200 disabled:opacity-50"
              >
                {promptText}
              </button>
            ))}
          </div>
        </div>

        {/* Command Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2 border-t border-cyan-500/25 bg-[#060B12] p-3"
        >
          <input
            type="text"
            aria-label="Ask JARVIS a question or command"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Enter command or analytical question for JARVIS..."
            className="flex-1 rounded-[2px] border border-cyan-500/30 bg-[#04070B] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-cyan-400/60 bg-cyan-600/30 px-4 py-2 font-mono text-xs font-semibold text-cyan-100 hover:bg-cyan-500/40 disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sending ? 'Processing...' : 'Transmit'}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
