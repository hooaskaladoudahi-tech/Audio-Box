import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Download,
  HardDrive,
  Layers,
  Mic,
  Pause,
  Play,
  Radio,
  ShieldCheck,
  Sliders,
  Users,
} from 'lucide-react';
import { studioAudioEngine } from '../services/audioEngine';
import type { AppView, MasteringSettings, StudioTrack } from '../types/audio';
import type { InstallerTarget } from './InstallerWizardModal';
import { PWAInstallButton } from './PWAInstallButton';

interface OverviewLandingProps {
  tracks: StudioTrack[];
  bpm: number;
  mastering: MasteringSettings;
  onNavigate: (view: AppView) => void;
  onOpenInstallerWizard: (target?: InstallerTarget, autoDownload?: boolean) => void;
  onLaunchStudioWithTour: () => void;
}

const PREVIEW_PADS = [
  { id: 'kick-808', label: '808 Kick' },
  { id: 'snare-crisp', label: 'Snare' },
  { id: 'acid-303', label: '303 Bass' },
  { id: 'sfx-whoosh', label: 'Whoosh FX' },
];

export const OverviewLanding: React.FC<OverviewLandingProps> = ({
  tracks,
  bpm,
  mastering,
  onNavigate,
  onOpenInstallerWizard,
  onLaunchStudioWithTour,
}) => {
  const [heroImgError, setHeroImgError] = useState(false);
  const [desktopImgError, setDesktopImgError] = useState(false);
  const [libraryImgError, setLibraryImgError] = useState(false);
  const [downloadedTarget, setDownloadedTarget] = useState<string | null>(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewStep, setPreviewStep] = useState(-1);
  const [activePad, setActivePad] = useState<string | null>(null);
  const [spectrumBars, setSpectrumBars] = useState<number[]>(() => Array(24).fill(0.14));

  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPreviewPlaying) {
      setSpectrumBars(Array(24).fill(0.14));
      return;
    }
    const freqData = new Uint8Array(new ArrayBuffer(128));
    const tick = () => {
      const ok = studioAudioEngine.getFrequencyData(freqData);
      if (ok) {
        const next: number[] = [];
        for (let i = 0; i < 24; i++) {
          next.push(Math.max(0.12, Math.min(1, (freqData[i * 2] || 0) / 220)));
        }
        setSpectrumBars(next);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPreviewPlaying]);

  useEffect(() => {
    return () => {
      studioAudioEngine.stopSequencer();
    };
  }, []);

  const toggleHeroPreview = () => {
    if (isPreviewPlaying) {
      studioAudioEngine.stopSequencer();
      setIsPreviewPlaying(false);
      setPreviewStep(-1);
    } else {
      setIsPreviewPlaying(true);
      studioAudioEngine.startSequencer(tracks, bpm, mastering, (step) => {
        setPreviewStep(step);
      });
    }
  };

  const triggerPad = (preset: string) => {
    studioAudioEngine.previewPreset(preset, mastering);
    setActivePad(preset);
    window.setTimeout(() => setActivePad((prev) => (prev === preset ? null : prev)), 220);
  };

  const handleGuidedDownload = (target: InstallerTarget) => {
    onOpenInstallerWizard(target, true);
    setDownloadedTarget(target);
    window.setTimeout(() => setDownloadedTarget(null), 3500);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-10 space-y-20">
      {/* 1. Editorial 2-Column Hero with Live Interactive Audio Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between py-2 space-y-8">
          <div className="space-y-5">
            <p className="text-xs font-medium tracking-wide text-amber-400">
              Cross-Platform Audio Studio · Windows, macOS &amp; Mobile
            </p>
            <h1 className="font-display text-[clamp(2.25rem,4vw,3.75rem)] font-bold leading-[1.06] tracking-tight text-white text-balance">
              Record voice notes, compose music, and master with AI anywhere.
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-[60ch]">
              Audio Box unifies voice memo capture, a royalty-free music and sound effects workstation,
              automated cloud backups, and real-time multi-user mixing with full offline mode on desktop and mobile.
            </p>
          </div>

          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => onOpenInstallerWizard(undefined, false)}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                Desktop Installer
              </button>

              <button
                type="button"
                onClick={() => {
                  studioAudioEngine.stopSequencer();
                  setIsPreviewPlaying(false);
                  onLaunchStudioWithTour();
                }}
                className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-4 h-4 text-amber-400" />
                Guided Tour
              </button>

              <PWAInstallButton variant="compact" />
            </div>

            {/* Interactive Sound Pad Strip right on Hero */}
            <div className="rounded-xl border border-white/10 bg-[#11151E] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={toggleHeroPreview}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    isPreviewPlaying
                      ? 'bg-red-600 text-white hover:bg-red-500'
                      : 'bg-white text-slate-950 hover:bg-slate-200'
                  }`}
                >
                  {isPreviewPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  )}
                  {isPreviewPlaying ? 'Stop Loop' : 'Audition Mix'}
                </button>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {bpm} BPM · {previewStep >= 0 ? `Step ${String(previewStep + 1).padStart(2, '0')}` : '4 Tracks'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {PREVIEW_PADS.map((pad) => (
                  <button
                    key={pad.id}
                    type="button"
                    onClick={() => triggerPad(pad.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                      activePad === pad.id
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-white/10 bg-[#0A0D12] text-slate-300 hover:border-white/30 hover:text-white'
                    }`}
                  >
                    {pad.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
              <span>Windows 10/11 (x64 &amp; ARM64)</span>
              <span aria-hidden="true">·</span>
              <span>macOS 13+ Universal</span>
              <span aria-hidden="true">·</span>
              <span>Offline IndexedDB Cache</span>
              <span aria-hidden="true">·</span>
              <span>24-bit / 48 kHz WAV Export</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-white/10 bg-[#12161F] min-h-[360px]">
          {!heroImgError ? (
            <img
              src="/src/assets/images/hero_audio_studio_1795870640855.jpg"
              alt="Audio Box mastering console with studio condenser microphone and acoustic paneling"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgError(true)}
              className="w-full h-full lg:h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-10 bg-gradient-to-br from-[#141923] to-[#0A0D12]">
              <Sliders className="w-10 h-10 text-amber-400 mb-3" />
              <p className="text-sm font-medium text-slate-200">Audio Box Mastering Console</p>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-6 space-y-3">
            {/* Live Audio Reactive Spectrum Bars */}
            <div className="flex items-end gap-1 h-10" aria-hidden="true">
              {spectrumBars.map((val, i) => (
                <div
                  key={i}
                  className={`flex-1 rounded-sm transition-transform duration-75 ${
                    isPreviewPlaying ? 'bg-amber-400/90' : 'bg-white/25'
                  }`}
                  style={{
                    height: '100%',
                    transform: `scaleY(${val})`,
                    transformOrigin: 'bottom',
                  }}
                />
              ))}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-200 font-mono tabular-nums">
              <span>48.0 kHz / 24-bit PCM</span>
              <span>{isPreviewPlaying ? 'Live WebAudio Bus Active' : 'Real-Time DSP Mastering Bus'}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. 4-Column Quantitative Capabilities Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-white/10 rounded-xl bg-[#11151E] divide-y sm:divide-y-0 sm:divide-x divide-white/10">
        <div className="p-6 space-y-1.5">
          <p className="text-xs text-slate-400">Export Fidelity</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums">48 kHz / 24-bit</p>
          <p className="text-xs text-slate-400">Lossless WAV &amp; stem project bundles</p>
        </div>
        <div className="p-6 space-y-1.5">
          <p className="text-xs text-slate-400">Offline Continuity</p>
          <p className="font-display text-2xl font-bold text-white">Local-First Sync</p>
          <p className="text-xs text-slate-400">IndexedDB recording queue + Service Worker</p>
        </div>
        <div className="p-6 space-y-1.5">
          <p className="text-xs text-slate-400">AI Mastering</p>
          <p className="font-display text-2xl font-bold text-white">Adaptive DSP</p>
          <p className="text-xs text-slate-400">3-band EQ, compression, warmth &amp; limiter</p>
        </div>
        <div className="p-6 space-y-1.5">
          <p className="text-xs text-slate-400">Collaboration</p>
          <p className="font-display text-2xl font-bold text-white">Live Multi-User</p>
          <p className="text-xs text-slate-400">WebSocket rooms + cloud project backups</p>
        </div>
      </section>

      {/* 3. Asymmetric Bento Capabilities */}
      <section className="space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <h2 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight text-balance">
              One continuous workflow from quick voice capture to final master.
            </h2>
            <p className="text-sm text-slate-400">
              Built for sound engineers, producers, podcasters, and hobbyists moving seamlessly between studio desktops and mobile capture.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('notes')}
            className="text-sm font-medium text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
          >
            Try Voice Notes Recorder →
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Col-span-2 Marquee Card */}
          <div className="lg:col-span-2 rounded-xl border border-white/10 bg-[#11151E] p-7 flex flex-col justify-between gap-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
              <div className="space-y-4">
                <span className="text-xs font-medium text-slate-400">01. Multi-Track Music &amp; SFX Creation</span>
                <h3 className="font-display text-xl font-semibold text-white">
                  Synthesize beats, melodic stems, and royalty-free sound effects inside your workspace.
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Program 16-step drum and synth patterns, design custom transitions, risers, and ambient beds,
                  and combine them with recorded voice takes on a unified Web Audio mixing console.
                </p>
                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('studio')}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-white text-slate-950 hover:bg-slate-200 transition-colors"
                  >
                    Open Music &amp; SFX Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('library')}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors"
                  >
                    Browse Sound Vault
                  </button>
                </div>
              </div>
              <div className="rounded-lg overflow-hidden border border-white/10 aspect-[4/3] bg-[#0A0D12]">
                {!libraryImgError ? (
                  <img
                    src="/src/assets/images/cloud_library_cover_1795870640958.jpg"
                    alt="Matte graphite acoustic diffuser plates"
                    referrerPolicy="no-referrer"
                    onError={() => setLibraryImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Layers className="w-8 h-8 text-amber-400" />
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-white/10 text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-amber-400" />
                  Voice Note Organizer
                </p>
                <p className="text-slate-400">Folders, tags, AI transcription cleanup, and instant shareable links.</p>
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-amber-400" />
                  Live Collab Sessions
                </p>
                <p className="text-slate-400">Presence awareness, shared faders, and timeline comments over WebSockets.</p>
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-amber-400" />
                  Automated Backups
                </p>
                <p className="text-slate-400">Timestamped cloud snapshots before mastering or after session edits.</p>
              </div>
            </div>
          </div>

          {/* Col-span-1 Feature Stack */}
          <div className="rounded-xl border border-white/10 bg-[#11151E] p-7 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <span className="text-xs font-medium text-slate-400">02. AI Mixing &amp; Cloud Sync</span>
              <h3 className="font-display text-xl font-semibold text-white">
                Calibrated mastering in seconds, synced across every device.
              </h3>
              <ul className="space-y-4 text-sm text-slate-300">
                <li className="flex items-start gap-3">
                  <Sliders className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                  <span>Target streaming (-14 LUFS), podcast (-16 LUFS), club (-9 LUFS), or crisp voice clarity.</span>
                </li>
                <li className="flex items-start gap-3">
                  <Radio className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                  <span>Integrated CC0 cloud sound library for instant preview, WAV download, and track insertion.</span>
                </li>
                <li className="flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                  <span>Owner-isolated Firestore security rules with encrypted Google Sign-In synchronization.</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="w-full py-2.5 px-4 text-xs font-semibold rounded-lg border border-white/15 text-white hover:bg-white/5 transition-colors"
            >
              Explore Cloud Sound Library
            </button>
          </div>
        </div>
      </section>

      {/* 4. Official Website Windows & macOS Guided Download Showcase */}
      <section className="rounded-xl border border-white/10 bg-[#11151E] overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 min-h-[260px] bg-[#0A0D12] border-b lg:border-b-0 lg:border-r border-white/10">
            {!desktopImgError ? (
              <img
                src="/src/assets/images/desktop_installer_showcase_1795870640901.jpg"
                alt="Audio Box desktop workstation on matte charcoal slate with reference headphones"
                referrerPolicy="no-referrer"
                onError={() => setDesktopImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center p-8">
                <Download className="w-10 h-10 text-amber-400" />
              </div>
            )}
          </div>

          <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-between gap-8">
            <div className="space-y-3">
              <p className="text-xs font-medium text-amber-400">Official Audio Box Distribution</p>
              <h2 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight text-balance">
                Install Audio Box natively on Windows and macOS.
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                Download the official desktop launcher with an interactive setup walkthrough, SHA-256 verification,
                and live device readiness diagnostics across Windows 10/11 and macOS Apple Silicon &amp; Intel.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => handleGuidedDownload('windows-x64')}
                className="flex items-center justify-between gap-3 p-4 rounded-lg border border-white/15 bg-[#0A0D12] hover:border-amber-500/60 transition-colors text-left"
              >
                <div>
                  <p className="text-sm font-semibold text-white">Windows 10 / 11 (x64)</p>
                  <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">AudioBox-Setup-Windows-x64.bat</p>
                </div>
                {downloadedTarget === 'windows-x64' ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Download className="w-4 h-4 text-amber-400 shrink-0" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handleGuidedDownload('macos-universal')}
                className="flex items-center justify-between gap-3 p-4 rounded-lg border border-white/15 bg-[#0A0D12] hover:border-amber-500/60 transition-colors text-left"
              >
                <div>
                  <p className="text-sm font-semibold text-white">macOS 13+ Universal</p>
                  <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">Apple Silicon &amp; Intel (.command)</p>
                </div>
                {downloadedTarget === 'macos-universal' ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Download className="w-4 h-4 text-amber-400 shrink-0" />
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10 text-xs text-slate-400">
              <span>Includes Windows ARM64, Linux, and mobile iOS/Android PWA.</span>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => onOpenInstallerWizard(undefined, false)}
                  className="text-white hover:text-amber-300 font-medium whitespace-nowrap"
                >
                  Open Guided Installer
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('downloads')}
                  className="text-amber-400 hover:text-amber-300 font-medium whitespace-nowrap"
                >
                  All Platforms →
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
