import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Download,
  FolderOpen,
  Mic,
  Pause,
  Play,
  Plus,
  Share2,
  Sliders,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { offlineCache } from '../services/offlineCache';
import type { VoiceNote } from '../types/audio';

interface VoiceNotesViewProps {
  user: User | null;
  onSignIn: () => void;
  onSendToStudio: (note: VoiceNote) => void;
}

const FOLDERS = ['All', 'Ideas', 'Meetings', 'Vocals', 'Field Foley', 'Songwriting'];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const VoiceNotesView: React.FC<VoiceNotesViewProps> = ({ user, onSignIn, onSendToStudio }) => {
  const [notes, setNotes] = useState<VoiceNote[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [liveLevel, setLiveLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [copiedNoteId, setCopiedNoteId] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const recordIntervalRef = useRef<number | null>(null);
  const peaksCollectorRef = useRef<number[]>([]);
  const audioElemRef = useRef<HTMLAudioElement | null>(null);
  const recordStartRef = useRef<number>(0);

  // Load offline notes immediately on mount
  useEffect(() => {
    void offlineCache.getVoiceNotes().then((cached) => {
      if (cached.length > 0) {
        setNotes(cached);
        setActiveNoteId((prev) => prev ?? cached[0].id);
      }
    });
  }, []);

  // Real-time Firestore sync when authenticated
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'voiceNotes'), where('ownerId', '==', user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const cloudNotes: VoiceNote[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            ownerId: data.ownerId,
            title: data.title,
            folder: data.folder,
            tags: Array.isArray(data.tags) ? data.tags : [],
            transcript: data.transcript || '',
            durationSec: Number(data.durationSec || 0),
            sampleRate: Number(data.sampleRate || 48000),
            waveformPeaks: Array.isArray(data.waveformPeaks) ? data.waveformPeaks : [],
            audioBase64: data.audioBase64 || '',
            mimeType: data.mimeType || 'audio/webm',
            isShared: Boolean(data.isShared),
            shareCode: data.shareCode || '',
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : new Date().toISOString(),
          };
        });
        cloudNotes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setNotes((prev) => {
          const pendingLocal = prev.filter((n) => n.pendingSync && !cloudNotes.some((c) => c.id === n.id));
          return [...pendingLocal, ...cloudNotes];
        });
        cloudNotes.forEach((n) => void offlineCache.saveVoiceNote(n));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'voiceNotes');
      }
    );
    return () => unsub();
  }, [user]);

  const syncNoteToCloud = async (note: VoiceNote) => {
    if (!user || !navigator.onLine) {
      await offlineCache.saveVoiceNote({ ...note, pendingSync: true });
      return;
    }
    const safeAudio = note.audioBase64.length <= 640000 ? note.audioBase64 : '';
    const ref = doc(db, 'voiceNotes', note.id);
    try {
      await setDoc(ref, {
        id: note.id,
        ownerId: user.uid,
        title: note.title.slice(0, 140),
        folder: note.folder.slice(0, 60),
        tags: note.tags.slice(0, 10).map((t) => t.slice(0, 32)),
        transcript: note.transcript.slice(0, 10000),
        durationSec: Math.max(0, Math.min(36000, note.durationSec)),
        sampleRate: Math.max(8000, Math.min(192000, note.sampleRate)),
        waveformPeaks: note.waveformPeaks.slice(0, 120).map((v) => Math.max(0, Math.min(1, Number(v.toFixed(3))))),
        audioBase64: safeAudio,
        mimeType: note.mimeType.slice(0, 64),
        isShared: note.isShared,
        shareCode: note.shareCode.slice(0, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await offlineCache.saveVoiceNote({ ...note, pendingSync: false });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `voiceNotes/${note.id}`);
    }
  };

  const startRecording = async () => {
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      const freqBuf = new Uint8Array(analyser.frequencyBinCount);

      peaksCollectorRef.current = [];
      meterTimerRef.current = window.setInterval(() => {
        analyser.getByteFrequencyData(freqBuf);
        const avg = freqBuf.reduce((a, b) => a + b, 0) / freqBuf.length / 255;
        const level = Math.min(1, avg * 2.2);
        setLiveLevel(level);
        if (peaksCollectorRef.current.length < 96) {
          peaksCollectorRef.current.push(Number(Math.max(0.08, level).toFixed(2)));
        }
      }, 90);

      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        if (meterTimerRef.current) clearInterval(meterTimerRef.current);
        if (recordIntervalRef.current) clearInterval(recordIntervalRef.current);
        stream.getTracks().forEach((t) => t.stop());
        void audioCtx.close();

        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          const elapsedSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
          const nowIso = new Date().toISOString();
          const newNote: VoiceNote = {
            id: `vn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            ownerId: user?.uid || 'local_offline',
            title: `Voice Memo ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
            folder: selectedFolder === 'All' ? 'Ideas' : selectedFolder,
            tags: ['voice-memo'],
            transcript: '',
            durationSec: elapsedSec,
            sampleRate: 48000,
            waveformPeaks:
              peaksCollectorRef.current.length > 0
                ? peaksCollectorRef.current
                : [0.2, 0.5, 0.7, 0.4, 0.8, 0.6, 0.3],
            audioBase64: dataUrl,
            mimeType: blob.type || 'audio/webm',
            isShared: false,
            shareCode: Math.random().toString(36).slice(2, 10),
            createdAt: nowIso,
            updatedAt: nowIso,
            pendingSync: !user || !navigator.onLine,
          };

          setNotes((prev) => [newNote, ...prev]);
          setActiveNoteId(newNote.id);
          await offlineCache.saveVoiceNote(newNote);
          if (user && navigator.onLine) {
            await syncNoteToCloud(newNote);
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setIsRecording(true);
      recorder.start(250);

      recordIntervalRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setMicError(
        err instanceof Error
          ? `Microphone access unavailable (${err.message}). Allow microphone permission or create a typed voice memo below.`
          : 'Microphone unavailable.'
      );
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setLiveLevel(0);
    }
  };

  const createQuickMemo = async () => {
    const nowIso = new Date().toISOString();
    const newNote: VoiceNote = {
      id: `vn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId: user?.uid || 'local_offline',
      title: 'Quick Vocal Sketch',
      folder: selectedFolder === 'All' ? 'Songwriting' : selectedFolder,
      tags: ['sketch', 'verse'],
      transcript: 'Verse melody idea in C minor at 112 BPM. Soft vocal doubling on chorus bar 8.',
      durationSec: 18,
      sampleRate: 48000,
      waveformPeaks: [0.2, 0.45, 0.75, 0.6, 0.88, 0.52, 0.68, 0.4, 0.72, 0.35],
      audioBase64: '',
      mimeType: 'audio/webm',
      isShared: false,
      shareCode: Math.random().toString(36).slice(2, 10),
      createdAt: nowIso,
      updatedAt: nowIso,
      pendingSync: !user || !navigator.onLine,
    };
    setNotes((prev) => [newNote, ...prev]);
    setActiveNoteId(newNote.id);
    await offlineCache.saveVoiceNote(newNote);
    if (user && navigator.onLine) {
      await syncNoteToCloud(newNote);
    }
  };

  const togglePlay = (note: VoiceNote) => {
    if (playingId === note.id) {
      audioElemRef.current?.pause();
      setPlayingId(null);
      return;
    }
    if (!note.audioBase64) return;
    if (audioElemRef.current) {
      audioElemRef.current.pause();
    }
    const audio = new Audio(note.audioBase64);
    audioElemRef.current = audio;
    audio.onended = () => setPlayingId(null);
    void audio.play();
    setPlayingId(note.id);
  };

  const updateNoteField = async (note: VoiceNote, patch: Partial<VoiceNote>) => {
    const updated: VoiceNote = {
      ...note,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    setNotes((prev) => prev.map((n) => (n.id === note.id ? updated : n)));
    await offlineCache.saveVoiceNote(updated);

    if (user && navigator.onLine && note.ownerId === user.uid) {
      try {
        await updateDoc(doc(db, 'voiceNotes', note.id), {
          title: updated.title.slice(0, 140),
          folder: updated.folder.slice(0, 60),
          tags: updated.tags.slice(0, 10),
          transcript: updated.transcript.slice(0, 10000),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `voiceNotes/${note.id}`);
      }
    }
  };

  const toggleShare = async (note: VoiceNote) => {
    const nextShared = !note.isShared;
    const shareUrl = `${window.location.origin}/?note=${note.id}&code=${note.shareCode}`;
    const updated = { ...note, isShared: nextShared, updatedAt: new Date().toISOString() };
    setNotes((prev) => prev.map((n) => (n.id === note.id ? updated : n)));
    await offlineCache.saveVoiceNote(updated);

    if (user && navigator.onLine && note.ownerId === user.uid) {
      try {
        await updateDoc(doc(db, 'voiceNotes', note.id), {
          isShared: nextShared,
          shareCode: updated.shareCode,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `voiceNotes/${note.id}`);
      }
    }

    if (nextShared && navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedNoteId(note.id);
      window.setTimeout(() => setCopiedNoteId(null), 2500);
    }
  };

  const deleteNote = async (note: VoiceNote) => {
    setNotes((prev) => prev.filter((n) => n.id !== note.id));
    await offlineCache.deleteVoiceNote(note.id);
    if (activeNoteId === note.id) setActiveNoteId(null);

    if (user && navigator.onLine && note.ownerId === user.uid) {
      try {
        await deleteDoc(doc(db, 'voiceNotes', note.id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `voiceNotes/${note.id}`);
      }
    }
  };

  const runAiOrganize = async (note: VoiceNote) => {
    setAiBusy(true);
    try {
      const resp = await fetch('/api/ai/organize-note', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentTitle: note.title,
          durationSec: note.durationSec,
          transcript: note.transcript || note.title,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to organize note');

      const nextTranscript = note.transcript
        ? `${note.transcript}\n\nSummary: ${data.summary}`
        : data.summary;

      await updateNoteField(note, {
        title: data.title || note.title,
        folder: FOLDERS.includes(data.folder) ? data.folder : note.folder,
        tags: Array.isArray(data.tags) ? data.tags.slice(0, 5) : note.tags,
        transcript: nextTranscript,
      });
    } catch (err) {
      setMicError(err instanceof Error ? err.message : 'AI organization failed');
    } finally {
      setAiBusy(false);
    }
  };

  const downloadNoteAudio = (note: VoiceNote) => {
    if (!note.audioBase64) return;
    const a = document.createElement('a');
    a.href = note.audioBase64;
    a.download = `${note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.webm`;
    a.click();
  };

  const filteredNotes = notes.filter((n) => {
    const folderMatch = selectedFolder === 'All' || n.folder === selectedFolder;
    const q = searchQuery.trim().toLowerCase();
    const qMatch =
      !q ||
      n.title.toLowerCase().includes(q) ||
      n.transcript.toLowerCase().includes(q) ||
      n.tags.some((t) => t.toLowerCase().includes(q));
    return folderMatch && qMatch;
  });

  const activeNote = notes.find((n) => n.id === activeNoteId) || filteredNotes[0] || null;

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-8 space-y-6">
      {/* Header & Recorder Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 border-b border-white/10 pb-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">Voice Notes</h1>
          <p className="text-sm text-slate-400">
            Record crisp audio memos offline or online, organize into folders, share links, and send directly to the studio mixer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!user && (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap"
            >
              <Cloud className="w-3.5 h-3.5 text-amber-400" />
              Sign In to Sync Cloud
            </button>
          )}

          <button
            type="button"
            onClick={() => void createQuickMemo()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Text Memo
          </button>

          {!isRecording ? (
            <button
              type="button"
              onClick={() => void startRecording()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              <Mic className="w-4 h-4" />
              Record Voice Note
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2.5 px-5 py-2.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-500 transition-colors whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Stop · <span className="font-mono tabular-nums">{formatDuration(recordSeconds)}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Recording Meter */}
      {isRecording && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/20 p-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
            <span className="text-sm font-medium text-white">Recording Live Input (48 kHz)</span>
            <span className="text-xs font-mono text-red-300 tabular-nums">{formatDuration(recordSeconds)}</span>
          </div>
          <div className="flex-1 max-w-md h-2.5 rounded-full bg-black/50 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all duration-75"
              style={{ width: `${Math.round(liveLevel * 100)}%` }}
            />
          </div>
        </div>
      )}

      {micError && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-200 flex items-center justify-between gap-4">
          <span>{micError}</span>
          <button type="button" onClick={() => setMicError(null)} className="text-amber-400 hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split Workspace: Folder & List + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex flex-wrap gap-1.5 p-1 rounded-lg bg-[#11151E] border border-white/10">
            {FOLDERS.map((folder) => (
              <button
                key={folder}
                type="button"
                onClick={() => setSelectedFolder(folder)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  selectedFolder === folder
                    ? 'bg-white/10 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {folder}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search voice notes, tags, or transcripts..."
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-white/10 bg-[#11151E] text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
          />

          <div className="rounded-xl border border-white/10 bg-[#11151E] divide-y divide-white/10">
            {filteredNotes.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <FolderOpen className="w-7 h-7 text-slate-500 mx-auto" />
                <p className="text-sm font-medium text-white">No voice notes in {selectedFolder}</p>
                <p className="text-xs text-slate-400">
                  Press Record Voice Note or create a quick text memo to start organizing your takes.
                </p>
              </div>
            ) : (
              filteredNotes.map((note) => {
                const isSelected = activeNote?.id === note.id;
                return (
                  <div
                    key={note.id}
                    onClick={() => setActiveNoteId(note.id)}
                    className={`p-4 cursor-pointer transition-colors ${
                      isSelected ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-semibold text-white truncate">{note.title}</p>
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                          <span>{note.folder}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{formatDuration(note.durationSec)}</span>
                          {note.isShared && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-400">Shared</span>
                            </>
                          )}
                        </div>
                      </div>
                      {note.audioBase64 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePlay(note);
                          }}
                          className="w-8 h-8 rounded-lg border border-white/15 bg-[#0A0D12] flex items-center justify-center text-white hover:border-amber-500 transition-colors shrink-0"
                          aria-label={playingId === note.id ? 'Pause voice note' : 'Play voice note'}
                        >
                          {playingId === note.id ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </div>

                    {/* Mini Waveform */}
                    <div className="mt-3 flex items-end gap-0.5 h-6">
                      {(note.waveformPeaks.length > 0 ? note.waveformPeaks : [0.3, 0.6, 0.4, 0.8, 0.5]).slice(0, 42).map((p, idx) => (
                        <span
                          key={idx}
                          className={`flex-1 rounded-sm ${isSelected ? 'bg-amber-400/80' : 'bg-slate-600/70'}`}
                          style={{ height: `${Math.max(15, Math.round(p * 100))}%` }}
                        />
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail Editor */}
        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#11151E] p-6 space-y-6">
          {activeNote ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
                <div className="space-y-2 flex-1 min-w-[220px]">
                  <input
                    type="text"
                    value={activeNote.title}
                    onChange={(e) => void updateNoteField(activeNote, { title: e.target.value })}
                    className="w-full font-display text-xl font-bold text-white bg-transparent border-b border-transparent focus:border-amber-500 focus:outline-none pb-0.5"
                  />
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                    <select
                      value={activeNote.folder}
                      onChange={(e) => void updateNoteField(activeNote, { folder: e.target.value })}
                      className="bg-[#0A0D12] border border-white/10 rounded-md px-2.5 py-1 text-slate-200 focus:outline-none focus:border-amber-500"
                    >
                      {FOLDERS.filter((f) => f !== 'All').map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                    <span className="font-mono tabular-nums">{formatDuration(activeNote.durationSec)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{Math.round(activeNote.sampleRate / 1000)} kHz</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => void runAiOrganize(activeNote)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 transition-colors disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {aiBusy ? 'Organizing...' : 'AI Organize'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleShare(activeNote)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    {copiedNoteId === activeNote.id ? 'Link Copied' : activeNote.isShared ? 'Shared' : 'Share'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSendToStudio(activeNote)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    Send to Studio
                  </button>
                  {activeNote.audioBase64 && (
                    <button
                      type="button"
                      onClick={() => downloadNoteAudio(activeNote)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors"
                      aria-label="Download recording"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void deleteNote(activeNote)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 transition-colors"
                    aria-label="Delete voice note"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-400">
                  Transcript &amp; Production Notes
                </label>
                <textarea
                  rows={6}
                  value={activeNote.transcript}
                  onChange={(e) => void updateNoteField(activeNote, { transcript: e.target.value })}
                  placeholder="Write lyrics, mixing notes, or click AI Organize to structure this voice memo..."
                  className="w-full rounded-lg border border-white/10 bg-[#0A0D12] p-3.5 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-500 leading-relaxed"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-400">Tags (comma-separated)</label>
                <input
                  type="text"
                  value={activeNote.tags.join(', ')}
                  onChange={(e) =>
                    void updateNoteField(activeNote, {
                      tags: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                        .slice(0, 10),
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                />
              </div>
            </>
          ) : (
            <div className="py-16 text-center space-y-2">
              <p className="text-sm font-medium text-white">Select or record a voice note</p>
              <p className="text-xs text-slate-400">Your voice memos sync offline locally and to Firestore when signed in.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
