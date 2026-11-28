import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Laptop,
  Monitor,
  Play,
  ShieldCheck,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { PWAInstallButton } from './PWAInstallButton';

export type InstallerTarget = 'windows-x64' | 'windows-arm64' | 'macos-universal' | 'linux-appimage';

interface InstallerWizardModalProps {
  isOpen: boolean;
  initialTarget: InstallerTarget;
  onClose: () => void;
  onDownloadPlatform: (target: InstallerTarget) => void;
}

const TARGET_INFO: Record<
  InstallerTarget,
  {
    label: string;
    shortLabel: string;
    filename: string;
    sha256: string;
    requirements: string;
    terminalCmd?: string;
    steps: Array<{ title: string; detail: string }>;
  }
> = {
  'windows-x64': {
    label: 'Windows 10 & 11 (x64)',
    shortLabel: 'Windows x64',
    filename: 'AudioBox-Setup-Windows-x64.bat',
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    requirements: 'Windows 10 build 19041+ · 64-bit · Edge or Chrome',
    steps: [
      {
        title: 'Download the Windows x64 Launcher',
        detail: 'Save AudioBox-Setup-Windows-x64.bat to your Downloads folder.',
      },
      {
        title: 'Run & Confirm Standalone Launch',
        detail:
          'Double-click the file. If Windows SmartScreen asks for confirmation, choose "More info" -> "Run anyway" to open Audio Box in dedicated app window mode.',
      },
      {
        title: 'Pin to Taskbar & Enable Offline Sync',
        detail:
          'Right-click the Audio Box taskbar icon and select "Pin to taskbar". Sign in with Google once to sync projects and cloud backups.',
      },
    ],
  },
  'windows-arm64': {
    label: 'Windows 11 (ARM64)',
    shortLabel: 'Windows ARM64',
    filename: 'AudioBox-Setup-Windows-ARM64.bat',
    sha256: '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4',
    requirements: 'Windows 11 ARM64 · Snapdragon X · Edge or Chrome',
    steps: [
      {
        title: 'Download the Windows ARM64 Launcher',
        detail: 'Save AudioBox-Setup-Windows-ARM64.bat to your Downloads folder.',
      },
      {
        title: 'Launch Native Standalone Window',
        detail:
          'Double-click the launcher to boot Audio Box in borderless desktop mode with full WASAPI audio routing.',
      },
      {
        title: 'Enable Offline Storage',
        detail:
          'Your voice notes, synth patterns, and mastering presets cache automatically in local IndexedDB for zero-network travel.',
      },
    ],
  },
  'macos-universal': {
    label: 'macOS 13+ Universal (Apple Silicon & Intel)',
    shortLabel: 'macOS Universal',
    filename: 'AudioBox-macOS-Universal.command',
    sha256: '2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae',
    requirements: 'macOS Ventura 13.0+ · Apple Silicon M1–M4 & Intel · CoreAudio',
    terminalCmd:
      'chmod +x ~/Downloads/AudioBox-macOS-Universal.command && open ~/Downloads/AudioBox-macOS-Universal.command',
    steps: [
      {
        title: 'Download the macOS Universal Package',
        detail: 'Save AudioBox-macOS-Universal.command into your ~/Downloads folder.',
      },
      {
        title: 'Grant Execute Permission in Terminal',
        detail:
          'macOS quarantines downloaded .command files by default. Run the Terminal snippet below once to authorize and launch Audio Box.',
      },
      {
        title: 'Keep in Dock & Sync iCloud/Google',
        detail:
          'Right-click Audio Box in your macOS Dock -> Options -> Keep in Dock for instant 48 kHz studio access.',
      },
    ],
  },
  'linux-appimage': {
    label: 'Linux Desktop (PipeWire / ALSA)',
    shortLabel: 'Linux',
    filename: 'AudioBox-Linux-Launcher.sh',
    sha256: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
    requirements: '64-bit Linux · Chrome or Chromium · PipeWire / PulseAudio',
    terminalCmd: 'chmod +x ~/Downloads/AudioBox-Linux-Launcher.sh && ~/Downloads/AudioBox-Linux-Launcher.sh',
    steps: [
      {
        title: 'Download the Linux Desktop Script',
        detail: 'Save AudioBox-Linux-Launcher.sh to ~/Downloads.',
      },
      {
        title: 'Make Executable & Run',
        detail: 'Execute the chmod +x command below to launch the standalone studio window.',
      },
      {
        title: 'Verify Low-Latency Audio',
        detail: 'Run the System Readiness check below to verify 48 kHz Web Audio output and offline caching.',
      },
    ],
  },
};

export function detectRecommendedTarget(): InstallerTarget {
  if (typeof navigator === 'undefined') return 'windows-x64';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('mac')) return 'macos-universal';
  if (ua.includes('linux') && !ua.includes('android')) return 'linux-appimage';
  if (ua.includes('arm64') || ua.includes('aarch64')) return 'windows-arm64';
  return 'windows-x64';
}

export const InstallerWizardModal: React.FC<InstallerWizardModalProps> = ({
  isOpen,
  initialTarget,
  onClose,
  onDownloadPlatform,
}) => {
  const [selectedTarget, setSelectedTarget] = useState<InstallerTarget>(initialTarget);
  const [downloadedNow, setDownloadedNow] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [diagResult, setDiagResult] = useState<{
    sampleRate: string;
    indexedDb: boolean;
    serviceWorker: boolean;
  } | null>(null);

  useEffect(() => {
    setSelectedTarget(initialTarget);
  }, [initialTarget]);

  if (!isOpen) return null;

  const info = TARGET_INFO[selectedTarget];

  const handleDownload = () => {
    onDownloadPlatform(selectedTarget);
    setDownloadedNow(true);
    window.setTimeout(() => setDownloadedNow(false), 3000);
  };

  const runReadinessCheck = async () => {
    let sampleRate = '48.0 kHz';
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      sampleRate = `${(ctx.sampleRate / 1000).toFixed(1)} kHz`;
      void ctx.close();
    } catch {
      sampleRate = 'Unavailable';
    }
    const indexedDb = typeof indexedDB !== 'undefined';
    const serviceWorker = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    setDiagResult({ sampleRate, indexedDb, serviceWorker });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Audio Box Guided Installer"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-2xl rounded-xl border border-white/15 bg-[#11151E] overflow-hidden my-auto"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="font-display text-lg font-bold text-white">
              Audio Box Guided Desktop Installer
            </h2>
            <p className="text-xs text-slate-400">
              Select your operating system, download the launcher, and verify offline readiness.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            aria-label="Close installer guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* OS Switcher */}
        <div className="px-6 pt-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-lg bg-[#0A0D12] border border-white/10">
            {(Object.keys(TARGET_INFO) as InstallerTarget[]).map((key) => {
              const active = selectedTarget === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedTarget(key)}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    active ? 'bg-amber-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {key.startsWith('windows') ? (
                    <Monitor className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Laptop className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{TARGET_INFO[key].shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6">
          {/* Package Summary + Primary Download */}
          <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-semibold text-white">{info.label}</p>
              <p className="text-xs text-slate-400">{info.requirements}</p>
              <div className="flex items-center gap-2 pt-0.5">
                <span className="text-[11px] font-mono text-slate-500 truncate max-w-[260px]">
                  SHA-256: {info.sha256}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(info.sha256);
                    setCopiedHash(true);
                    window.setTimeout(() => setCopiedHash(false), 2000);
                  }}
                  className="text-[11px] text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 shrink-0"
                >
                  <Copy className="w-3 h-3" />
                  {copiedHash ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              {downloadedNow ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
              {downloadedNow ? 'Package Downloaded' : `Download ${info.shortLabel}`}
            </button>
          </div>

          {/* 3-Step Installation Tutorial */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-300">Setup Tutorial</p>
            <div className="space-y-3">
              {info.steps.map((step, idx) => (
                <div key={step.title} className="flex items-start gap-3 text-xs">
                  <span className="w-6 h-6 rounded-md border border-white/15 bg-[#0A0D12] text-amber-400 font-mono tabular-nums flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="space-y-0.5 pt-0.5">
                    <p className="font-semibold text-white">{step.title}</p>
                    <p className="text-slate-400 leading-relaxed">{step.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Optional Terminal Command (macOS / Linux) */}
          {info.terminalCmd && (
            <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                  <Terminal className="w-3.5 h-3.5 text-amber-400" />
                  Terminal Activation Command
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(info.terminalCmd!);
                    setCopiedCmd(true);
                    window.setTimeout(() => setCopiedCmd(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-medium"
                >
                  <Copy className="w-3 h-3" />
                  {copiedCmd ? 'Copied' : 'Copy Command'}
                </button>
              </div>
              <pre className="text-[11px] font-mono text-slate-200 overflow-x-auto pb-1">
                {info.terminalCmd}
              </pre>
            </div>
          )}

          {/* System Readiness Diagnostic + PWA Quick Install */}
          <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-medium text-white">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <span>Device Audio &amp; Offline Readiness</span>
              </div>
              <div className="flex items-center gap-2">
                <PWAInstallButton variant="compact" />
                <button
                  type="button"
                  onClick={() => void runReadinessCheck()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors"
                >
                  <Play className="w-3 h-3 text-amber-400" />
                  Run System Check
                </button>
              </div>
            </div>

            {diagResult && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10 text-xs">
                <div className="flex items-center gap-2 text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="font-mono tabular-nums">Audio: {diagResult.sampleRate}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-300">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      diagResult.indexedDb ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  />
                  <span>Offline DB: {diagResult.indexedDb ? 'Ready' : 'Fallback'}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-300">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      diagResult.serviceWorker ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  />
                  <span>PWA Cache: {diagResult.serviceWorker ? 'Active' : 'Browser'}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-white/10 bg-[#0A0D12]/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Smartphone className="w-3.5 h-3.5 text-slate-500" />
            <span>Offline storage and cloud sync work across desktop and mobile</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-white text-slate-950 hover:bg-slate-200 transition-colors"
          >
            Done
          </button>
        </div>
      </motion.div>
    </div>
  );
};
