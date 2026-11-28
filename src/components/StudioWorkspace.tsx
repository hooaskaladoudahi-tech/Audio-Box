import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Cloud,
  Download,
  History,
  LogOut,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  Save,
  Share2,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Users,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useCollabSocket } from '../hooks/useCollabSocket';
import {
  exportProjectMix,
  renderSingleSoundWav,
  studioAudioEngine,
} from '../services/audioEngine';
import { offlineCache } from '../services/offlineCache';
import type {
  AudioProject,
  ExportFormat,
  MasteringSettings,
  ProjectBackup,
  StudioTrack,
} from '../types/audio';

interface StudioWorkspaceProps {
  user: User | null;
  project: AudioProject;
  tracks: StudioTrack[];
  initialShowTour?: boolean;
  onProjectChange: (project: AudioProject) => void;
  onTracksChange: (tracks: StudioTrack[]) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenLibrary: () => void;
}

const SFX_PRESETS = [
  { id: 'sfx-whoosh', label: 'Cinematic Whoosh', dur: 1.8 },
  { id: 'sfx-impact', label: 'Deep Sub Impact', dur: 2.0 },
  { id: 'sfx-riser', label: 'Harmonic Riser', dur: 2.2 },
  { id: 'sfx-laser', label: 'Sci-Fi Pulse', dur: 0.8 },
  { id: 'sfx-click', label: 'Tactile UI Click', dur: 0.5 },
  { id: 'sfx-rain', label: 'Studio Rain Bed', dur: 2.5 },
  { id: 'sfx-vinyl', label: 'Vinyl Dust Crackle', dur: 2.5 },
];

const MASTER_TARGETS = [
  { id: 'streaming-14', label: 'Streaming (-14 LUFS)' },
  { id: 'podcast-16', label: 'Podcast (-16 LUFS)' },
  { id: 'club-9', label: 'Club / Electronic (-9 LUFS)' },
  { id: 'voice-clarity', label: 'Voice Clarity' },
  { id: 'cinematic', label: 'Cinematic Wide' },
];

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  user,
  project,
  tracks,
  initialShowTour = false,
  onProjectChange,
  onTracksChange,
  onSignIn,
  onSignOut,
  onOpenLibrary,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [showTour, setShowTour] = useState(initialShowTour);
  const [tourStep, setTourStep] = useState(0);
  const [dockTab, setDockTab] = useState<'mastering' | 'sfx' | 'backups'>('mastering');
  const [masterTarget, setMasterTarget] = useState('streaming-14');
  const [aiMasteringBusy, setAiMasteringBusy] = useState(false);
  const [aiNotes, setAiNotes] = useState<string>(
    'Calibrated neutral bus with gentle 100 Hz weight and transparent peak limiting.'
  );
  const [predictedLufs, setPredictedLufs] = useState<string>('-14.0 LUFS');
  const [aiError, setAiError] = useState<string | null>(null);

  // SFX Generator state
  const [sfxPreset, setSfxPreset] = useState('sfx-whoosh');
  const [sfxPitch, setSfxPitch] = useState(1.0);
  const [sfxDur, setSfxDur] = useState(1.8);
  const [sfxDownloading, setSfxDownloading] = useState(false);

  // Backups & Export state
  const [backups, setBackups] = useState<ProjectBackup[]>([]);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('wav-24');
  const [exportBusy, setExportBusy] = useState(false);
  const [lastExportResult, setLastExportResult] = useState<{ filename: string; peakDbfs: number } | null>(null);
  const [collabCopied, setCollabCopied] = useState(false);
  const [commentText, setCommentText] = useState('');

  const spectrumCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const spectrumRafRef = useRef<number | null>(null);
  const isRemoteUpdateRef = useRef(false);

  // WebSocket Real-Time Collaboration
  const {
    connected: wsConnected,
    collaborators,
    comments,
    sendStateSync,
    sendTrackUpdate,
    sendFocusTrack,
    addComment,
  } = useCollabSocket({
    sessionId: project.id,
    userName: user?.displayName || 'Studio Engineer',
    enabled: project.isCollabOpen,
    onRemoteState: useCallback(
      (data) => {
        isRemoteUpdateRef.current = true;
        if (typeof data.bpm === 'number' || data.mastering) {
          onProjectChange({
            ...project,
            bpm: data.bpm ?? project.bpm,
            mastering: data.mastering ?? project.mastering,
          });
        }
        if (Array.isArray(data.tracks) && data.tracks.length > 0) {
          onTracksChange(data.tracks);
        }
        window.setTimeout(() => {
          isRemoteUpdateRef.current = false;
        }, 50);
      },
      [onProjectChange, onTracksChange, project]
    ),
    onRemoteTrackUpdate: useCallback(
      (trackId, patch) => {
        isRemoteUpdateRef.current = true;
        onTracksChange(tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)));
        window.setTimeout(() => {
          isRemoteUpdateRef.current = false;
        }, 50);
      },
      [onTracksChange, tracks]
    ),
  });

  // Sync live audio engine state when tracks/bpm/mastering change
  useEffect(() => {
    studioAudioEngine.setState(tracks, project.bpm);
    studioAudioEngine.updateMastering(project.mastering);
  }, [tracks, project.bpm, project.mastering]);

  // Real-time FFT Spectrum visualizer
  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const freqData = new Uint8Array(new ArrayBuffer(128));

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.fillStyle = '#0A0D12';
      ctx.fillRect(0, 0, w, h);

      const hasAudio = studioAudioEngine.getFrequencyData(freqData);
      const barCount = 48;
      const barW = w / barCount;

      for (let i = 0; i < barCount; i++) {
        const val = hasAudio && isPlaying ? freqData[i] / 255 : 0.04;
        const barH = Math.max(3, val * (h - 10));
        ctx.fillStyle = val > 0.72 ? '#F59E0B' : val > 0.4 ? '#E2E8F0' : '#475569';
        ctx.fillRect(i * barW + 2, h - barH, Math.max(2, barW - 4), barH);
      }

      spectrumRafRef.current = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      if (spectrumRafRef.current) cancelAnimationFrame(spectrumRafRef.current);
    };
  }, [isPlaying]);

  // Load backups from IndexedDB + Firestore
  useEffect(() => {
    void offlineCache.getBackupsByProject(project.id).then((local) => {
      if (local.length > 0) setBackups(local);
    });
  }, [project.id]);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'projects', project.id, 'backups'),
      where('ownerId', '==', user.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const cloudBackups: ProjectBackup[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            projectId: data.projectId,
            ownerId: data.ownerId,
            label: data.label,
            trigger: data.trigger,
            tracksCount: Number(data.tracksCount || 0),
            bpm: Number(data.bpm || 112),
            masterPresetName: data.masterPresetName || 'Studio Neutral',
            mastering: data.mastering,
            tracksSnapshot: Array.isArray(data.tracksSnapshot) ? data.tracksSnapshot : [],
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
          };
        });
        cloudBackups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setBackups(cloudBackups);
        cloudBackups.forEach((b) => void offlineCache.saveBackup(b));
      },
      () => {
        // Silently retain offline backups if project hasn't been created in cloud yet
      }
    );
    return () => unsub();
  }, [project.id, user]);

  // Persist project & tracks to Firestore when signed in
  const persistProjectToCloud = useCallback(
    async (proj: AudioProject, currentTracks: StudioTrack[]) => {
      await offlineCache.saveProject(proj);
      for (const t of currentTracks) await offlineCache.saveTrack(t);
      if (!user || !navigator.onLine) return;

      const projectRef = doc(db, 'projects', proj.id);
      try {
        const existingSnap = await getDoc(projectRef);
        if (existingSnap.exists()) {
          await updateDoc(projectRef, {
            title: proj.title.slice(0, 140),
            bpm: Math.max(40, Math.min(240, proj.bpm)),
            sampleRate: proj.sampleRate,
            tracksCount: currentTracks.length,
            isCollabOpen: proj.isCollabOpen,
            masterPresetName: proj.masterPresetName.slice(0, 80),
            mastering: proj.mastering,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(projectRef, {
            id: proj.id,
            ownerId: user.uid,
            title: proj.title.slice(0, 140),
            bpm: Math.max(40, Math.min(240, proj.bpm)),
            sampleRate: proj.sampleRate,
            tracksCount: currentTracks.length,
            isCollabOpen: proj.isCollabOpen,
            masterPresetName: proj.masterPresetName.slice(0, 80),
            mastering: proj.mastering,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `projects/${proj.id}`);
      }
    },
    [user]
  );

  const createCloudBackup = async (trigger: 'auto' | 'manual' | 'pre-master', customLabel?: string) => {
    const id = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const snapshot: ProjectBackup = {
      id,
      projectId: project.id,
      ownerId: user?.uid || 'local_offline',
      label: customLabel || `${trigger === 'pre-master' ? 'Pre-Master' : trigger === 'auto' ? 'Auto Backup' : 'Manual Snapshot'} · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      trigger,
      tracksCount: tracks.length,
      bpm: project.bpm,
      masterPresetName: project.masterPresetName,
      mastering: project.mastering,
      tracksSnapshot: tracks.slice(0, 16).map((t) => ({
        id: t.id,
        name: t.name,
        type: t.type,
        volume: t.volume,
        pan: t.pan,
        muted: t.muted,
        solo: t.solo,
        eqLow: t.eqLow,
        eqMid: t.eqMid,
        eqHigh: t.eqHigh,
        color: t.color,
        pattern: t.pattern.slice(0, 16),
        synthPreset: t.synthPreset,
        librarySoundId: t.librarySoundId,
      })),
      createdAt: new Date().toISOString(),
    };

    setBackups((prev) => [snapshot, ...prev]);
    await offlineCache.saveBackup(snapshot);

    if (user && navigator.onLine) {
      await persistProjectToCloud(project, tracks);
      try {
        await setDoc(doc(db, 'projects', project.id, 'backups', id), {
          id,
          projectId: project.id,
          ownerId: user.uid,
          label: snapshot.label.slice(0, 120),
          trigger: snapshot.trigger,
          tracksCount: snapshot.tracksCount,
          bpm: snapshot.bpm,
          masterPresetName: snapshot.masterPresetName.slice(0, 80),
          mastering: snapshot.mastering,
          tracksSnapshot: snapshot.tracksSnapshot,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `projects/${project.id}/backups/${id}`);
      }
    }

    setBackupNotice('Snapshot saved');
    window.setTimeout(() => setBackupNotice(null), 2500);
  };

  // Automated cloud backup every 90 seconds when edits exist
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (user && navigator.onLine && tracks.length > 0) {
        void createCloudBackup('auto');
      }
    }, 90000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, project.id, tracks.length]);

  const togglePlay = () => {
    if (isPlaying) {
      studioAudioEngine.stopSequencer();
      setIsPlaying(false);
      setCurrentStep(-1);
    } else {
      setIsPlaying(true);
      studioAudioEngine.startSequencer(tracks, project.bpm, project.mastering, (step) => {
        setCurrentStep(step);
      });
    }
  };

  useEffect(() => {
    return () => {
      studioAudioEngine.stopSequencer();
    };
  }, []);

  const updateTrack = (trackId: string, patch: Partial<StudioTrack>) => {
    const nextTracks = tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t));
    onTracksChange(nextTracks);
    const updated = nextTracks.find((t) => t.id === trackId);
    if (updated) {
      void offlineCache.saveTrack(updated);
      if (project.isCollabOpen && !isRemoteUpdateRef.current) {
        sendTrackUpdate(trackId, patch);
      }
    }
  };

  const toggleStep = (track: StudioTrack, stepIdx: number) => {
    const nextPattern = [...track.pattern];
    nextPattern[stepIdx] = nextPattern[stepIdx] > 0 ? 0 : 60;
    updateTrack(track.id, { pattern: nextPattern });
  };

  const addTrack = (kind: 'drums' | 'synth' | 'sfx', preset?: string, label?: string) => {
    const id = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const defaultPatterns: Record<string, number[]> = {
      'kick-808': [60, 0, 0, 0, 60, 0, 0, 0, 60, 0, 0, 0, 60, 0, 60, 0],
      'snare-crisp': [0, 0, 0, 0, 60, 0, 0, 0, 0, 0, 0, 0, 60, 0, 0, 0],
      'hihat-closed': [60, 0, 60, 0, 60, 0, 60, 0, 60, 0, 60, 0, 60, 0, 60, 60],
      'acid-303': [48, 0, 55, 0, 48, 0, 60, 0, 51, 0, 55, 0, 48, 0, 58, 0],
      'warm-pad': [60, 0, 0, 0, 0, 0, 0, 0, 63, 0, 0, 0, 0, 0, 0, 0],
      'fm-bell': [60, 0, 0, 67, 0, 0, 63, 0, 60, 0, 0, 72, 0, 0, 67, 0],
    };
    const chosenPreset = preset || (kind === 'drums' ? 'hihat-closed' : kind === 'synth' ? 'fm-bell' : 'sfx-whoosh');
    const newTrack: StudioTrack = {
      id,
      projectId: project.id,
      ownerId: user?.uid || 'local_offline',
      name: label || (kind === 'drums' ? 'Hi-Hat Studio' : kind === 'synth' ? 'FM Bell Synth' : 'Custom SFX'),
      type: kind,
      volume: 0.85,
      pan: 0,
      muted: false,
      solo: false,
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
      color: kind === 'drums' ? '#F59E0B' : kind === 'synth' ? '#38BDF8' : '#34D399',
      pattern:
        defaultPatterns[chosenPreset] || [60, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      synthPreset: chosenPreset,
      librarySoundId: '',
      isCollabOpen: project.isCollabOpen,
    };
    const nextTracks = [...tracks, newTrack];
    onTracksChange(nextTracks);
    void offlineCache.saveTrack(newTrack);
    if (project.isCollabOpen) sendStateSync({ tracks: nextTracks });
  };

  const removeTrack = async (trackId: string) => {
    const nextTracks = tracks.filter((t) => t.id !== trackId);
    onTracksChange(nextTracks);
    await offlineCache.deleteTrack(trackId);
    if (user && navigator.onLine) {
      try {
        await deleteDoc(doc(db, 'projects', project.id, 'tracks', trackId));
      } catch {
        // Ignore if not synced yet
      }
    }
    if (project.isCollabOpen) sendStateSync({ tracks: nextTracks });
  };

  const updateMastering = (patch: Partial<MasteringSettings>, presetName?: string) => {
    const nextMastering = { ...project.mastering, ...patch };
    const nextProject: AudioProject = {
      ...project,
      mastering: nextMastering,
      masterPresetName: presetName || 'Custom Master',
    };
    onProjectChange(nextProject);
    void offlineCache.saveProject(nextProject);
    if (project.isCollabOpen && !isRemoteUpdateRef.current) {
      sendStateSync({ mastering: nextMastering });
    }
  };

  const runAiMastering = async () => {
    setAiError(null);
    setAiMasteringBusy(true);
    try {
      await createCloudBackup('pre-master', `Pre-AI Master (${project.masterPresetName})`);
      const res = await fetch('/api/ai/master', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectTitle: project.title,
          targetProfile: masterTarget,
          bpm: project.bpm,
          tracks: tracks.map((t) => ({
            name: t.name,
            type: t.type,
            volume: t.volume,
            eqLow: t.eqLow,
            eqMid: t.eqMid,
            eqHigh: t.eqHigh,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI Mastering failed');

      const m = data.mastering;
      updateMastering(
        {
          eqLowGain: Number(m.eqLowGain ?? 0),
          eqMidGain: Number(m.eqMidGain ?? 0),
          eqHighGain: Number(m.eqHighGain ?? 0),
          compThreshold: Number(m.compThreshold ?? -18),
          compRatio: Number(m.compRatio ?? 3),
          stereoWidth: Number(m.stereoWidth ?? 1.1),
          limiterCeiling: Number(m.limiterCeiling ?? -0.5),
          warmth: Number(m.warmth ?? 0.25),
        },
        m.presetName || 'AI Mastered'
      );
      setPredictedLufs(m.predictedLufs || '-14.0 LUFS');
      setAiNotes(m.engineeringNotes || 'AI mastering profile applied to live output bus.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to run AI mastering');
    } finally {
      setAiMasteringBusy(false);
    }
  };

  const restoreBackup = (backup: ProjectBackup) => {
    const restoredTracks: StudioTrack[] = backup.tracksSnapshot.map((s) => ({
      ...s,
      projectId: project.id,
      ownerId: user?.uid || 'local_offline',
      isCollabOpen: project.isCollabOpen,
    }));
    onTracksChange(restoredTracks);
    onProjectChange({
      ...project,
      bpm: backup.bpm,
      masterPresetName: backup.masterPresetName,
      mastering: backup.mastering,
    });
    setBackupNotice(`Restored "${backup.label}"`);
    window.setTimeout(() => setBackupNotice(null), 2500);
  };

  const toggleCollab = async () => {
    const nextOpen = !project.isCollabOpen;
    const nextProject = { ...project, isCollabOpen: nextOpen };
    onProjectChange(nextProject);
    await persistProjectToCloud(nextProject, tracks);

    if (nextOpen) {
      const shareUrl = `${window.location.origin}/?view=studio&session=${project.id}`;
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        setCollabCopied(true);
        window.setTimeout(() => setCollabCopied(false), 3000);
      }
    }
  };

  const handleExport = async () => {
    setExportBusy(true);
    try {
      const result = await exportProjectMix(
        tracks,
        project.bpm,
        project.sampleRate,
        project.mastering,
        exportFormat,
        project.title
      );
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      a.click();
      URL.revokeObjectURL(url);
      setLastExportResult({ filename: result.filename, peakDbfs: result.peakDbfs });
    } finally {
      setExportBusy(false);
    }
  };

  const handleDownloadSfx = async () => {
    setSfxDownloading(true);
    try {
      const wavBlob = await renderSingleSoundWav(sfxPreset, sfxDur, project.sampleRate, sfxPitch);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sfxPreset}-royalty-free.wav`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setSfxDownloading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-6 space-y-6">
      {/* Studio Transport & Session Bar */}
      <div className="rounded-xl border border-white/10 bg-[#11151E] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={togglePlay}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              isPlaying
                ? 'bg-red-600 text-white hover:bg-red-500'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
            }`}
          >
            {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            {isPlaying ? 'Stop' : 'Play Mix'}
          </button>

          <input
            type="text"
            value={project.title}
            onChange={(e) => onProjectChange({ ...project, title: e.target.value })}
            aria-label="Project title"
            className="font-display text-base font-bold text-white bg-transparent border-b border-white/15 focus:border-amber-500 focus:outline-none px-1 py-0.5 w-44 sm:w-56"
          />

          <div className="flex items-center gap-3 text-xs text-slate-300 border-l border-white/10 pl-4">
            <label className="flex items-center gap-1.5">
              <span className="text-slate-400">BPM</span>
              <input
                type="number"
                min={40}
                max={240}
                value={project.bpm}
                onChange={(e) => {
                  const val = Math.max(40, Math.min(240, Number(e.target.value) || 112));
                  onProjectChange({ ...project, bpm: val });
                  if (project.isCollabOpen) sendStateSync({ bpm: val });
                }}
                className="w-16 rounded border border-white/10 bg-[#0A0D12] px-2 py-1 font-mono tabular-nums text-white focus:outline-none focus:border-amber-500"
              />
            </label>

            <select
              value={project.sampleRate}
              onChange={(e) =>
                onProjectChange({
                  ...project,
                  sampleRate: Number(e.target.value) as 44100 | 48000 | 96000,
                })
              }
              aria-label="Sample rate"
              className="rounded border border-white/10 bg-[#0A0D12] px-2 py-1 font-mono tabular-nums text-white focus:outline-none focus:border-amber-500"
            >
              <option value={44100}>44.1 kHz</option>
              <option value={48000}>48.0 kHz</option>
              <option value={96000}>96.0 kHz</option>
            </select>

            <span className="font-mono tabular-nums text-amber-400 hidden sm:inline">
              STEP {currentStep >= 0 ? String(currentStep + 1).padStart(2, '0') : '00'}/16
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/15 text-slate-300 hover:bg-white/5 transition-colors whitespace-nowrap"
              title={`Signed in as ${user.email}`}
            >
              <Cloud className="w-3.5 h-3.5 text-emerald-400" />
              <span>{user.displayName?.split(' ')[0] || 'Synced'}</span>
              <LogOut className="w-3 h-3 text-slate-400" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap"
            >
              <Cloud className="w-3.5 h-3.5 text-amber-400" />
              Cloud Sync Sign-In
            </button>
          )}

          <button
            type="button"
            onClick={() => void toggleCollab()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              project.isCollabOpen
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-white/15 text-slate-200 hover:bg-white/5'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            {collabCopied
              ? 'Session Link Copied'
              : project.isCollabOpen
              ? `Live Collab (${Math.max(1, collaborators.length)})`
              : 'Start Live Collab'}
          </button>

          <button
            type="button"
            onClick={() => void createCloudBackup('manual')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {backupNotice || 'Save Backup'}
          </button>

          <button
            type="button"
            onClick={() => setShowTour((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              showTour
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                : 'border-white/15 text-slate-200 hover:bg-white/5'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Studio Guide
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-white text-slate-950 hover:bg-slate-200 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Audio
          </button>
        </div>
      </div>

      {/* Interactive Studio Guide Walkthrough */}
      {showTour && (
        <div className="rounded-xl border border-amber-500/30 bg-[#121722] p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-sm font-bold text-white">
                Interactive Studio Tutorial
              </h2>
              <p className="text-xs text-slate-400">
                Click any step below to jump straight to that tool inside your live workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowTour(false)}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/5"
              aria-label="Close studio guide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                title: '01. Sequencer & Playback',
                desc: 'Press Play Mix and toggle any of the 16 step pads or add Drums/Bass tracks.',
                action: () => {
                  setTourStep(0);
                  if (!isPlaying) togglePlay();
                },
              },
              {
                title: '02. Royalty-Free SFX',
                desc: 'Open the SFX Creator tab to synthesize Whooshes, Impacts, and Rain beds.',
                action: () => {
                  setTourStep(1);
                  setDockTab('sfx');
                },
              },
              {
                title: '03. AI Auto-Mastering',
                desc: 'Pick Streaming (-14 LUFS) or Podcast and calibrate EQ, compression & warmth.',
                action: () => {
                  setTourStep(2);
                  setDockTab('mastering');
                },
              },
              {
                title: '04. Cloud Backup & Export',
                desc: 'Save cloud snapshots, invite collaborators live, or render 24-bit WAV.',
                action: () => {
                  setTourStep(3);
                  setDockTab('backups');
                },
              },
            ].map((item, idx) => (
              <button
                key={item.title}
                type="button"
                onClick={item.action}
                className={`p-3.5 rounded-lg border text-left transition-colors space-y-1 ${
                  tourStep === idx
                    ? 'border-amber-500 bg-amber-500/10'
                    : 'border-white/10 bg-[#0A0D12] hover:border-white/25'
                }`}
              >
                <p className="text-xs font-semibold text-white">{item.title}</p>
                <p className="text-[11px] text-slate-400 leading-relaxed">{item.desc}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Live WebSocket Collaborators Strip (only visible when collab active) */}
      {project.isCollabOpen && (
        <div className="rounded-lg border border-white/10 bg-[#11151E] px-4 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3">
            <span className="text-slate-400">
              {wsConnected ? 'Real-Time Room Connected' : 'Connecting room...'}
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <div className="flex flex-wrap items-center gap-3">
              {collaborators.map((c) => (
                <span key={c.clientId} className="inline-flex items-center gap-1.5 text-slate-200">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: c.color }}
                  />
                  {c.userName}
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const url = `${window.location.origin}/?view=studio&session=${project.id}`;
              void navigator.clipboard?.writeText(url);
              setCollabCopied(true);
              window.setTimeout(() => setCollabCopied(false), 2500);
            }}
            className="inline-flex items-center gap-1.5 text-amber-400 hover:text-amber-300 font-medium"
          >
            <Share2 className="w-3.5 h-3.5" />
            Copy Invite Link
          </button>
        </div>
      )}

      {/* Multi-Track Sequencer & Console */}
      <div className="rounded-xl border border-white/10 bg-[#11151E] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <span>Multi-Track Sequencer &amp; Channel Strips</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono tabular-nums text-slate-400">{tracks.length} Tracks</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => addTrack('drums', 'hihat-closed', 'Hi-Hat Tight')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-white/15 text-slate-200 hover:bg-white/5"
            >
              <Plus className="w-3 h-3" /> Drums
            </button>
            <button
              type="button"
              onClick={() => addTrack('synth', 'acid-303', '303 Bassline')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-white/15 text-slate-200 hover:bg-white/5"
            >
              <Plus className="w-3 h-3" /> Bass / Synth
            </button>
            <button
              type="button"
              onClick={() => addTrack('sfx', 'sfx-whoosh', 'Whoosh FX')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-white/15 text-slate-200 hover:bg-white/5"
            >
              <Plus className="w-3 h-3" /> SFX
            </button>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white/10 text-white hover:bg-white/15"
            >
              + Cloud Library
            </button>
          </div>
        </div>

        <div className="divide-y divide-white/10">
          {tracks.map((track) => {
            const focusingCollab = collaborators.find((c) => c.activeTrackId === track.id);
            return (
              <div
                key={track.id}
                onMouseEnter={() => project.isCollabOpen && sendFocusTrack(track.id)}
                className="p-4 grid grid-cols-1 xl:grid-cols-12 gap-4 items-center hover:bg-white/[0.02]"
              >
                {/* Channel Strip Controls */}
                <div className="xl:col-span-5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className="w-2.5 h-8 rounded-sm shrink-0"
                      style={{ backgroundColor: track.color }}
                    />
                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        value={track.name}
                        onChange={(e) => updateTrack(track.id, { name: e.target.value })}
                        className="w-full text-sm font-semibold text-white bg-transparent focus:outline-none focus:border-b focus:border-amber-500 truncate"
                      />
                      <div className="flex items-center gap-2 text-[11px] text-slate-400">
                        <span className="capitalize">{track.type}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{track.synthPreset}</span>
                        {focusingCollab && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span style={{ color: focusingCollab.color }}>{focusingCollab.userName}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateTrack(track.id, { muted: !track.muted })}
                      className={`w-7 h-7 rounded text-xs font-bold border transition-colors ${
                        track.muted
                          ? 'bg-red-600 border-red-500 text-white'
                          : 'border-white/15 text-slate-400 hover:text-white'
                      }`}
                      title="Mute"
                    >
                      M
                    </button>
                    <button
                      type="button"
                      onClick={() => updateTrack(track.id, { solo: !track.solo })}
                      className={`w-7 h-7 rounded text-xs font-bold border transition-colors ${
                        track.solo
                          ? 'bg-amber-500 border-amber-400 text-slate-950'
                          : 'border-white/15 text-slate-400 hover:text-white'
                      }`}
                      title="Solo"
                    >
                      S
                    </button>

                    <div className="flex items-center gap-1.5 w-24">
                      <Volume2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={track.volume}
                        onChange={(e) => updateTrack(track.id, { volume: Number(e.target.value) })}
                        className="w-full accent-amber-500"
                        aria-label={`${track.name} volume`}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => void removeTrack(track.id)}
                      className="p-1.5 text-slate-500 hover:text-red-400 transition-colors"
                      aria-label={`Remove ${track.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 16-Step Sequencer Grid */}
                <div className="xl:col-span-7 grid grid-cols-8 sm:grid-cols-[repeat(16,minmax(0,1fr))] gap-1.5">
                  {track.pattern.slice(0, 16).map((val, stepIdx) => {
                    const active = val > 0;
                    const isHead = currentStep === stepIdx;
                    const isBeatStart = stepIdx % 4 === 0;
                    return (
                      <button
                        key={stepIdx}
                        type="button"
                        onClick={() => toggleStep(track, stepIdx)}
                        className={`h-9 rounded-md border text-[10px] font-mono tabular-nums transition-colors ${
                          active
                            ? 'bg-amber-500 border-amber-400 text-slate-950 font-semibold'
                            : isBeatStart
                            ? 'bg-[#181E2B] border-white/15 text-slate-500 hover:border-white/30'
                            : 'bg-[#0A0D12] border-white/10 text-slate-600 hover:border-white/25'
                        } ${isHead ? 'ring-2 ring-white' : ''}`}
                        aria-label={`Step ${stepIdx + 1}`}
                      >
                        {stepIdx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Studio Dock: AI Mastering · SFX Creator · Cloud Backups & Collab */}
      <div className="rounded-xl border border-white/10 bg-[#11151E] overflow-hidden">
        <div className="px-5 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0A0D12] border border-white/10">
            <button
              type="button"
              onClick={() => setDockTab('mastering')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                dockTab === 'mastering' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 text-amber-400" />
              AI Mastering Bus
            </button>
            <button
              type="button"
              onClick={() => setDockTab('sfx')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                dockTab === 'sfx' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5 text-amber-400" />
              Royalty-Free SFX Creator
            </button>
            <button
              type="button"
              onClick={() => setDockTab('backups')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                dockTab === 'backups' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5 text-amber-400" />
              Cloud Backups &amp; Comments
            </button>
          </div>

          <div className="text-xs font-mono text-slate-400 tabular-nums">
            Preset: <span className="text-white">{project.masterPresetName}</span> · Target:{' '}
            <span className="text-amber-400">{predictedLufs}</span>
          </div>
        </div>

        {/* Tab 1: AI Mastering */}
        {dockTab === 'mastering' && (
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5 space-y-5">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-400">Mastering Target Profile</label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <select
                    value={masterTarget}
                    onChange={(e) => setMasterTarget(e.target.value)}
                    className="flex-1 rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    {MASTER_TARGETS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={aiMasteringBusy}
                    onClick={() => void runAiMastering()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {aiMasteringBusy ? 'Analyzing Mix...' : 'AI Auto-Master'}
                  </button>
                </div>
              </div>

              {aiError && (
                <p className="text-xs text-red-400 bg-red-950/30 border border-red-500/30 rounded-lg p-3">
                  {aiError}
                </p>
              )}

              <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-4 space-y-2">
                <p className="text-xs font-semibold text-white">Engineering Notes</p>
                <p className="text-xs text-slate-300 leading-relaxed">{aiNotes}</p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-400">Live Master Bus Spectrum</p>
                <canvas
                  ref={spectrumCanvasRef}
                  width={420}
                  height={96}
                  className="w-full h-24 rounded-lg border border-white/10"
                />
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
              {[
                { key: 'eqLowGain', label: 'EQ Low (100 Hz)', min: -12, max: 12, step: 0.5, unit: ' dB' },
                { key: 'eqMidGain', label: 'EQ Presence (1.1 kHz)', min: -12, max: 12, step: 0.5, unit: ' dB' },
                { key: 'eqHighGain', label: 'EQ Air (7.8 kHz)', min: -12, max: 12, step: 0.5, unit: ' dB' },
                { key: 'compThreshold', label: 'Comp Threshold', min: -48, max: 0, step: 1, unit: ' dB' },
                { key: 'compRatio', label: 'Comp Ratio', min: 1, max: 16, step: 0.5, unit: ':1' },
                { key: 'stereoWidth', label: 'Stereo Width', min: 0.4, max: 1.8, step: 0.05, unit: 'x' },
                { key: 'limiterCeiling', label: 'Limiter Ceiling', min: -6, max: -0.1, step: 0.1, unit: ' dBFS' },
                { key: 'warmth', label: 'Analog Warmth', min: 0, max: 0.9, step: 0.05, unit: '' },
              ].map((ctrl) => {
                const value = project.mastering[ctrl.key as keyof MasteringSettings];
                return (
                  <div key={ctrl.key} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{ctrl.label}</span>
                      <span className="font-mono tabular-nums text-amber-400">
                        {value.toFixed(1)}
                        {ctrl.unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={value}
                      onChange={(e) =>
                        updateMastering({ [ctrl.key]: Number(e.target.value) } as Partial<MasteringSettings>)
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 2: Royalty-Free SFX Creator */}
        {dockTab === 'sfx' && (
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-4">
              <div className="space-y-1">
                <h3 className="font-display text-lg font-semibold text-white">
                  Procedural Sound Effects Synthesizer
                </h3>
                <p className="text-xs text-slate-400">
                  Generate 100% royalty-free transitions, impacts, UI taps, and atmospheric textures in-app.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {SFX_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSfxPreset(p.id);
                      setSfxDur(p.dur);
                    }}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors ${
                      sfxPreset === p.id
                        ? 'border-amber-500 bg-amber-500/10 text-amber-300'
                        : 'border-white/10 bg-[#0A0D12] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 space-y-5 rounded-xl border border-white/10 bg-[#0A0D12] p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Pitch / Tone Shift</span>
                    <span className="font-mono tabular-nums text-white">{sfxPitch.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={sfxPitch}
                    onChange={(e) => setSfxPitch(Number(e.target.value))}
                    className="w-full accent-amber-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Export Duration</span>
                    <span className="font-mono tabular-nums text-white">{sfxDur.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={4.0}
                    step={0.1}
                    value={sfxDur}
                    onChange={(e) => setSfxDur(Number(e.target.value))}
                    className="w-full accent-amber-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => studioAudioEngine.previewPreset(sfxPreset, project.mastering, sfxPitch)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-white text-slate-950 hover:bg-slate-200 transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  Preview SFX
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const found = SFX_PRESETS.find((x) => x.id === sfxPreset);
                    addTrack('sfx', sfxPreset, found?.label || 'Custom SFX');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add to Timeline
                </button>
                <button
                  type="button"
                  disabled={sfxDownloading}
                  onClick={() => void handleDownloadSfx()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  {sfxDownloading ? 'Rendering WAV...' : 'Download WAV'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Automated Cloud Backups & Real-Time Comments */}
        {dockTab === 'backups' && (
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-white">
                  Automated &amp; Manual Cloud Backups
                </h3>
                <button
                  type="button"
                  onClick={() => void createCloudBackup('manual')}
                  className="text-xs font-medium text-amber-400 hover:text-amber-300"
                >
                  + Create Snapshot
                </button>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0A0D12] divide-y divide-white/10 max-h-60 overflow-y-auto">
                {backups.length === 0 ? (
                  <p className="p-4 text-xs text-slate-400">
                    Snapshots are saved automatically before AI mastering and every 90s when signed in.
                  </p>
                ) : (
                  backups.map((b) => (
                    <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{b.label}</p>
                        <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {b.tracksCount} tracks · {b.bpm} BPM · {b.trigger}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => restoreBackup(b)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-white/15 text-slate-200 hover:bg-white/5 shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Restore
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="lg:col-span-6 space-y-4">
              <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-amber-400" />
                Session Collaboration Notes
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!commentText.trim()) return;
                  addComment(Math.max(0, currentStep) * 0.25, commentText.trim());
                  setCommentText('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Leave a mix note at current step..."
                  className="flex-1 rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400"
                >
                  Post
                </button>
              </form>

              <div className="rounded-lg border border-white/10 bg-[#0A0D12] divide-y divide-white/10 max-h-44 overflow-y-auto">
                {comments.length === 0 ? (
                  <p className="p-4 text-xs text-slate-400">
                    Enable Live Collab to share real-time mix comments across collaborators.
                  </p>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="px-4 py-2.5 text-xs space-y-0.5">
                      <div className="flex items-center justify-between text-slate-400">
                        <span className="font-semibold text-white">{c.author}</span>
                        <span className="font-mono tabular-nums">{c.timeSec.toFixed(2)}s</span>
                      </div>
                      <p className="text-slate-300">{c.text}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* High-Fidelity Multi-Format Export Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#12161F] p-6 space-y-5">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-bold text-white">Export High-Fidelity Master</h3>
              <p className="text-xs text-slate-400">
                Renders all active tracks through your live 3-band EQ, warmth, compressor, and ceiling limiter.
              </p>
            </div>

            <div className="space-y-2">
              {[
                { id: 'wav-24' as const, name: '24-bit Lossless WAV (Studio Master)', desc: `${project.sampleRate / 1000} kHz PCM` },
                { id: 'wav-16' as const, name: '16-bit CD Quality WAV', desc: `${project.sampleRate / 1000} kHz PCM` },
                { id: 'webm-opus' as const, name: 'Streaming Master WAV', desc: 'Normalized peak ceiling' },
                { id: 'project-json' as const, name: 'Audio Box Stem Bundle (.json)', desc: 'Full pattern & DSP settings' },
              ].map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setExportFormat(fmt.id)}
                  className={`w-full p-3 rounded-lg border text-left flex items-center justify-between transition-colors ${
                    exportFormat === fmt.id
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-white/10 bg-[#0A0D12] hover:border-white/25'
                  }`}
                >
                  <div>
                    <p className="text-xs font-semibold text-white">{fmt.name}</p>
                    <p className="text-[11px] text-slate-400">{fmt.desc}</p>
                  </div>
                </button>
              ))}
            </div>

            {lastExportResult && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200 flex items-center justify-between">
                <span className="truncate">{lastExportResult.filename}</span>
                <span className="font-mono tabular-nums shrink-0">Peak {lastExportResult.peakDbfs} dBFS</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-white/15 text-slate-300 hover:bg-white/5"
              >
                Close
              </button>
              <button
                type="button"
                disabled={exportBusy}
                onClick={() => void handleExport()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {exportBusy ? 'Rendering Offline Mix...' : 'Render & Download'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
