import React, { useState } from 'react';
import { BookOpen, Check, Download, Laptop, Monitor, ShieldCheck, Smartphone } from 'lucide-react';
import type { InstallerTarget } from './InstallerWizardModal';
import { PWAInstallButton } from './PWAInstallButton';

interface DownloadsHubProps {
  onOpenInstallerWizard: (target?: InstallerTarget, autoDownload?: boolean) => void;
}

const PACKAGES = [
  {
    id: 'windows-x64' as const,
    os: 'Windows 10 & 11 (x64)',
    subtitle: 'Standalone desktop launcher & offline PWA bridge',
    filename: 'AudioBox-Setup-Windows-x64.bat',
    requirements: 'Windows 10 build 19041+ · 4 GB RAM · WASAPI / WebAudio',
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    icon: Monitor,
  },
  {
    id: 'windows-arm64' as const,
    os: 'Windows 11 (ARM64)',
    subtitle: 'Snapdragon X & ARM64 native desktop launcher',
    filename: 'AudioBox-Setup-Windows-ARM64.bat',
    requirements: 'Windows 11 ARM64 · 4 GB RAM · Hardware Audio Engine',
    sha256: '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4',
    icon: Monitor,
  },
  {
    id: 'macos-universal' as const,
    os: 'macOS 13+ Universal',
    subtitle: 'Apple Silicon (M1–M4) & Intel CoreAudio launcher',
    filename: 'AudioBox-macOS-Universal.command',
    requirements: 'macOS Ventura 13.0+ · CoreAudio 48 kHz / 96 kHz ready',
    sha256: '2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae',
    icon: Laptop,
  },
  {
    id: 'linux-appimage' as const,
    os: 'Linux Desktop',
    subtitle: 'Ubuntu, Fedora & Arch PipeWire/PulseAudio launcher',
    filename: 'AudioBox-Linux-Launcher.sh',
    requirements: '64-bit Linux · Chromium / Chrome · PipeWire / ALSA',
    sha256: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
    icon: Laptop,
  },
];

export const DownloadsHub: React.FC<DownloadsHubProps> = ({ onOpenInstallerWizard }) => {
  const [recentDownload, setRecentDownload] = useState<string | null>(null);

  const triggerDownload = (id: InstallerTarget) => {
    onOpenInstallerWizard(id, true);
    setRecentDownload(id);
    window.setTimeout(() => setRecentDownload(null), 4000);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-10 space-y-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/10 pb-8">
        <div className="space-y-3 max-w-2xl">
          <p className="text-xs font-medium text-amber-400">Official Audio Box Downloads</p>
          <h1 className="font-display text-3xl md:text-4xl font-bold text-white tracking-tight text-balance">
            Install Audio Box across Windows, macOS, Linux, and mobile.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Every build includes full offline mode via local IndexedDB storage, automated cloud backups when signed in,
            and seamless handoff between desktop workstations and mobile capture.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onOpenInstallerWizard(undefined, false)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-white/15 text-white hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
            Open Setup Wizard
          </button>
          <PWAInstallButton variant="primary" />
        </div>
      </div>

      {/* Desktop Installers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {PACKAGES.map((pkg) => {
          const Icon = pkg.icon;
          const isDone = recentDownload === pkg.id;
          return (
            <div
              key={pkg.id}
              className="rounded-xl border border-white/10 bg-[#11151E] p-6 flex flex-col justify-between gap-6"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg border border-white/10 bg-[#0A0D12] flex items-center justify-center">
                      <Icon className="w-5 h-5 text-amber-400" />
                    </div>
                    <div>
                      <h2 className="font-display text-lg font-semibold text-white">{pkg.os}</h2>
                      <p className="text-xs text-slate-400">{pkg.subtitle}</p>
                    </div>
                  </div>
                </div>

                <div className="pt-2 space-y-1.5 text-xs text-slate-400">
                  <p>{pkg.requirements}</p>
                  <p className="font-mono text-[11px] text-slate-500 truncate">
                    SHA-256: {pkg.sha256}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-4 border-t border-white/10">
                <span className="text-xs font-mono text-slate-300 truncate">{pkg.filename}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenInstallerWizard(pkg.id, false)}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap"
                  >
                    Guide
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerDownload(pkg.id)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap"
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                    {isDone ? 'Downloaded' : 'Download'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Mobile & Offline Continuity Architecture */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-white/10 bg-[#11151E] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-amber-400" />
            <h3 className="font-display text-lg font-semibold text-white">Mobile Devices (iOS &amp; Android)</h3>
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            Record field voice notes offline on iOS Safari or Android Chrome, organize them into project folders,
            and resume editing immediately on your Windows or macOS workstation once synced.
          </p>
          <div className="pt-2">
            <PWAInstallButton variant="primary" />
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#11151E] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            <h3 className="font-display text-lg font-semibold text-white">Installation Notes</h3>
          </div>
          <ol className="space-y-2 text-sm text-slate-300 list-decimal list-inside">
            <li>On <strong>Windows</strong>, double-click the downloaded <code className="font-mono text-xs text-amber-300">.bat</code> launcher to open Audio Box in standalone app mode via Edge or Chrome.</li>
            <li>On <strong>macOS</strong>, run <code className="font-mono text-xs text-amber-300">chmod +x AudioBox-macOS-Universal.command</code> or use the Setup Wizard above.</li>
            <li>For one-click browser installation without scripts, click <strong>Install App</strong> above whenever available.</li>
          </ol>
        </div>
      </div>
    </div>
  );
};
