import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutAccount, testFirestoreConnection } from './firebase';
import { CloudLibraryView } from './components/CloudLibraryView';
import { DownloadsHub } from './components/DownloadsHub';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  detectRecommendedTarget,
  InstallerWizardModal,
  type InstallerTarget,
} from './components/InstallerWizardModal';
import { Navbar } from './components/Navbar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OverviewLanding } from './components/OverviewLanding';
import { StudioWorkspace } from './components/StudioWorkspace';
import { VoiceNotesView } from './components/VoiceNotesView';
import { offlineCache } from './services/offlineCache';
import type { AppView, AudioProject, CloudSoundItem, StudioTrack, VoiceNote } from './types/audio';

const DEFAULT_PROJECT: AudioProject = {
  id: 'audiobox_main_session',
  ownerId: 'local_offline',
  title: 'Late Night Mastering Sketch',
  bpm: 112,
  sampleRate: 48000,
  tracksCount: 4,
  isCollabOpen: false,
  masterPresetName: 'Streaming Balanced',
  mastering: {
    eqLowGain: 1.5,
    eqMidGain: 0.5,
    eqHighGain: 2.0,
    compThreshold: -18,
    compRatio: 3.0,
    stereoWidth: 1.1,
    limiterCeiling: -0.5,
    warmth: 0.2,
  },
};

const DEFAULT_TRACKS: StudioTrack[] = [
  {
    id: 'trk_kick',
    projectId: 'audiobox_main_session',
    ownerId: 'local_offline',
    name: '808 Sub Kick',
    type: 'drums',
    volume: 0.95,
    pan: 0,
    muted: false,
    solo: false,
    eqLow: 1,
    eqMid: 0,
    eqHigh: 0,
    color: '#F59E0B',
    pattern: [60, 0, 0, 0, 60, 0, 0, 0, 60, 0, 0, 0, 60, 0, 60, 0],
    synthPreset: 'kick-808',
    librarySoundId: 'lib_sub_kick_808',
    isCollabOpen: false,
  },
  {
    id: 'trk_snare',
    projectId: 'audiobox_main_session',
    ownerId: 'local_offline',
    name: 'Crisp Studio Snare',
    type: 'drums',
    volume: 0.85,
    pan: -0.05,
    muted: false,
    solo: false,
    eqLow: 0,
    eqMid: 1.5,
    eqHigh: 2,
    color: '#F43F5E',
    pattern: [0, 0, 0, 0, 60, 0, 0, 0, 0, 0, 0, 0, 60, 0, 0, 0],
    synthPreset: 'snare-crisp',
    librarySoundId: 'lib_analog_snare',
    isCollabOpen: false,
  },
  {
    id: 'trk_bass',
    projectId: 'audiobox_main_session',
    ownerId: 'local_offline',
    name: '303 Sub Bass',
    type: 'synth',
    volume: 0.78,
    pan: 0,
    muted: false,
    solo: false,
    eqLow: 2,
    eqMid: 0,
    eqHigh: -1,
    color: '#38BDF8',
    pattern: [48, 0, 55, 0, 48, 0, 60, 0, 51, 0, 55, 0, 48, 0, 58, 0],
    synthPreset: 'acid-303',
    librarySoundId: 'lib_acid_bass_line',
    isCollabOpen: false,
  },
  {
    id: 'trk_pad',
    projectId: 'audiobox_main_session',
    ownerId: 'local_offline',
    name: 'Tape Warmth Pad',
    type: 'synth',
    volume: 0.65,
    pan: 0.1,
    muted: false,
    solo: false,
    eqLow: -1,
    eqMid: 0.5,
    eqHigh: 1.5,
    color: '#34D399',
    pattern: [60, 0, 0, 0, 0, 0, 0, 0, 63, 0, 0, 0, 0, 0, 0, 0],
    synthPreset: 'warm-pad',
    librarySoundId: 'lib_warm_pad_cmin',
    isCollabOpen: false,
  },
];

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [user, setUser] = useState<User | null>(null);
  const [project, setProject] = useState<AudioProject>(DEFAULT_PROJECT);
  const [tracks, setTracks] = useState<StudioTrack[]>(DEFAULT_TRACKS);
  const [authError, setAuthError] = useState<string | null>(null);
  const [installerOpen, setInstallerOpen] = useState(false);
  const [installerTarget, setInstallerTarget] = useState<InstallerTarget>(() => detectRecommendedTarget());
  const [studioTourOnOpen, setStudioTourOnOpen] = useState(false);

  // Read deep-linked view / collab session from URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view') as AppView | null;
    const sessionParam = params.get('session');
    if (viewParam && ['overview', 'studio', 'notes', 'library', 'downloads'].includes(viewParam)) {
      setActiveView(viewParam);
    }
    if (sessionParam) {
      setActiveView('studio');
      setProject((prev) => ({
        ...prev,
        id: sessionParam.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || prev.id,
        isCollabOpen: true,
      }));
    }
  }, []);

  // Validate Firestore connection and watch Auth state
  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
    });
    return () => unsub();
  }, []);

  // Hydrate offline cached project & tracks if saved locally
  useEffect(() => {
    void (async () => {
      const cachedProjects = await offlineCache.getProjects();
      const matched = cachedProjects.find((p) => p.id === project.id);
      if (matched) setProject(matched);
      const cachedTracks = await offlineCache.getTracksByProject(project.id);
      if (cachedTracks.length > 0) setTracks(cachedTracks);
    })();
  }, [project.id]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed');
    }
  };

  const handleDownloadPlatform = (target: InstallerTarget) => {
    const a = document.createElement('a');
    a.href = `/api/download/${target}`;
    a.download = '';
    a.click();
  };

  const handleOpenInstallerWizard = (target?: InstallerTarget, autoDownload = false) => {
    const chosen = target || detectRecommendedTarget();
    setInstallerTarget(chosen);
    setInstallerOpen(true);
    if (autoDownload) {
      handleDownloadPlatform(chosen);
    }
  };

  const handleSendNoteToStudio = (note: VoiceNote) => {
    const newTrack: StudioTrack = {
      id: `trk_vn_${Date.now()}`,
      projectId: project.id,
      ownerId: user?.uid || 'local_offline',
      name: note.title.slice(0, 48),
      type: 'voice',
      volume: 1.0,
      pan: 0,
      muted: false,
      solo: false,
      eqLow: -1,
      eqMid: 2.5,
      eqHigh: 2,
      color: '#A78BFA',
      pattern: [60, 0, 0, 0, 0, 0, 0, 0, 60, 0, 0, 0, 0, 0, 0, 0],
      synthPreset: 'vocal-formant',
      librarySoundId: note.id,
      isCollabOpen: project.isCollabOpen,
      voiceAudioBase64: note.audioBase64,
    };
    setTracks((prev) => [...prev, newTrack]);
    setActiveView('studio');
  };

  const handleAddLibrarySoundToStudio = (sound: CloudSoundItem) => {
    const newTrack: StudioTrack = {
      id: `trk_lib_${Date.now()}`,
      projectId: project.id,
      ownerId: user?.uid || 'local_offline',
      name: sound.title.slice(0, 48),
      type: 'library',
      volume: 0.85,
      pan: 0,
      muted: false,
      solo: false,
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
      color: '#34D399',
      pattern:
        sound.category === 'drums'
          ? [60, 0, 0, 0, 60, 0, 0, 0, 60, 0, 0, 0, 60, 0, 0, 0]
          : [60, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      synthPreset: sound.synthPreset,
      librarySoundId: sound.id,
      isCollabOpen: project.isCollabOpen,
    };
    setTracks((prev) => [...prev, newTrack]);
    setActiveView('studio');
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#0A0D12] text-[#F4F5F7]">
        <Navbar activeView={activeView} onNavigate={setActiveView} />

        {authError && (
          <div className="mx-auto max-w-[1440px] w-full px-6 pt-4">
            <div className="rounded-lg border border-red-500/30 bg-red-950/20 px-4 py-2.5 text-xs text-red-200 flex items-center justify-between">
              <span>{authError}</span>
              <button type="button" onClick={() => setAuthError(null)} className="underline">
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="flex-1">
          {activeView === 'overview' && (
            <OverviewLanding
              tracks={tracks}
              bpm={project.bpm}
              mastering={project.mastering}
              onNavigate={(view) => {
                setStudioTourOnOpen(false);
                setActiveView(view);
              }}
              onOpenInstallerWizard={handleOpenInstallerWizard}
              onLaunchStudioWithTour={() => {
                setStudioTourOnOpen(true);
                setActiveView('studio');
              }}
            />
          )}

          {activeView === 'studio' && (
            <StudioWorkspace
              user={user}
              project={project}
              tracks={tracks}
              initialShowTour={studioTourOnOpen}
              onProjectChange={setProject}
              onTracksChange={setTracks}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void signOutAccount()}
              onOpenLibrary={() => setActiveView('library')}
            />
          )}

          {activeView === 'notes' && (
            <VoiceNotesView
              user={user}
              onSignIn={() => void handleSignIn()}
              onSendToStudio={handleSendNoteToStudio}
            />
          )}

          {activeView === 'library' && (
            <CloudLibraryView
              user={user}
              mastering={project.mastering}
              onAddSoundToStudio={handleAddLibrarySoundToStudio}
            />
          )}

          {activeView === 'downloads' && (
            <DownloadsHub onOpenInstallerWizard={handleOpenInstallerWizard} />
          )}
        </main>

        <footer className="border-t border-white/10 mt-16">
          <div className="mx-auto max-w-[1440px] px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
            <div className="flex items-center gap-3">
              <span className="font-display font-semibold text-white">Audio Box</span>
              <span aria-hidden="true">·</span>
              <span>Windows, macOS, Linux &amp; Mobile Offline Studio</span>
            </div>
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => handleOpenInstallerWizard(undefined, false)}
                className="hover:text-white transition-colors"
              >
                Guided Installer
              </button>
              <button type="button" onClick={() => setActiveView('library')} className="hover:text-white transition-colors">
                CC0 Sound Vault
              </button>
              <button type="button" onClick={() => setActiveView('studio')} className="hover:text-white transition-colors">
                Web Studio
              </button>
            </div>
          </div>
        </footer>

        <InstallerWizardModal
          isOpen={installerOpen}
          initialTarget={installerTarget}
          onClose={() => setInstallerOpen(false)}
          onDownloadPlatform={handleDownloadPlatform}
        />

        <OfflineIndicator />
      </div>
    </ErrorBoundary>
  );
}
