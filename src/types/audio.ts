export type AppView = 'overview' | 'studio' | 'notes' | 'library' | 'downloads';

export type TrackType = 'voice' | 'synth' | 'drums' | 'sfx' | 'library';

export interface MasteringSettings {
  eqLowGain: number; // -18 to 18 dB
  eqMidGain: number; // -18 to 18 dB
  eqHighGain: number; // -18 to 18 dB
  compThreshold: number; // -60 to 0 dB
  compRatio: number; // 1 to 20
  stereoWidth: number; // 0 to 2
  limiterCeiling: number; // -12 to 0 dBFS
  warmth: number; // 0 to 1
}

export interface StudioTrack {
  id: string;
  projectId: string;
  ownerId: string;
  name: string;
  type: TrackType;
  volume: number; // 0 to 2
  pan: number; // -1 to 1
  muted: boolean;
  solo: boolean;
  eqLow: number;
  eqMid: number;
  eqHigh: number;
  color: string;
  pattern: number[]; // 16-step sequence (0 = off, >0 = velocity/MIDI pitch)
  synthPreset: string;
  librarySoundId: string;
  isCollabOpen: boolean;
  voiceAudioBase64?: string;
}

export interface AudioProject {
  id: string;
  ownerId: string;
  title: string;
  bpm: number;
  sampleRate: 44100 | 48000 | 96000;
  tracksCount: number;
  isCollabOpen: boolean;
  masterPresetName: string;
  mastering: MasteringSettings;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProjectBackup {
  id: string;
  projectId: string;
  ownerId: string;
  label: string;
  trigger: 'auto' | 'manual' | 'pre-master';
  tracksCount: number;
  bpm: number;
  masterPresetName: string;
  mastering: MasteringSettings;
  tracksSnapshot: Array<{
    id: string;
    name: string;
    type: TrackType;
    volume: number;
    pan: number;
    muted: boolean;
    solo: boolean;
    eqLow: number;
    eqMid: number;
    eqHigh: number;
    color: string;
    pattern: number[];
    synthPreset: string;
    librarySoundId: string;
  }>;
  createdAt: string;
}

export interface VoiceNote {
  id: string;
  ownerId: string;
  title: string;
  folder: string;
  tags: string[];
  transcript: string;
  durationSec: number;
  sampleRate: number;
  waveformPeaks: number[];
  audioBase64: string;
  mimeType: string;
  isShared: boolean;
  shareCode: string;
  createdAt: string;
  updatedAt: string;
  pendingSync?: boolean;
}

export interface CloudSoundItem {
  id: string;
  title: string;
  category: 'drums' | 'synth' | 'foley' | 'ambience' | 'vocal' | 'fx';
  bpm: number;
  key?: string;
  durationSec: number;
  sampleRate: number;
  synthPreset: string;
  tags: string[];
  license: string;
  ownerId?: string;
}

export interface CollaboratorPresence {
  clientId: string;
  userName: string;
  color: string;
  activeTrackId: string | null;
}

export interface TimelineComment {
  id: string;
  author: string;
  timeSec: number;
  text: string;
  createdAt: string;
}

export type ExportFormat = 'wav-24' | 'wav-16' | 'webm-opus' | 'project-json';
