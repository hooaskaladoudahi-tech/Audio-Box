import React, { useEffect, useState } from 'react';
import { Download, Play, Plus, Search, Upload } from 'lucide-react';
import type { User } from 'firebase/auth';
import { collection, onSnapshot, serverTimestamp, setDoc, doc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { renderSingleSoundWav, studioAudioEngine } from '../services/audioEngine';
import type { CloudSoundItem, MasteringSettings } from '../types/audio';

interface CloudLibraryViewProps {
  user: User | null;
  mastering: MasteringSettings;
  onAddSoundToStudio: (sound: CloudSoundItem) => void;
}

const CATEGORIES: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All Sounds' },
  { id: 'drums', label: 'Drums' },
  { id: 'synth', label: 'Synth' },
  { id: 'fx', label: 'Sound FX' },
  { id: 'foley', label: 'Foley' },
  { id: 'ambience', label: 'Ambience' },
  { id: 'vocal', label: 'Vocal' },
];

export const CloudLibraryView: React.FC<CloudLibraryViewProps> = ({
  user,
  mastering,
  onAddSoundToStudio,
}) => {
  const [catalogSounds, setCatalogSounds] = useState<CloudSoundItem[]>([]);
  const [communitySounds, setCommunitySounds] = useState<CloudSoundItem[]>([]);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [publishTitle, setPublishTitle] = useState('');
  const [publishCategory, setPublishCategory] = useState<CloudSoundItem['category']>('fx');
  const [publishPreset, setPublishPreset] = useState('sfx-whoosh');
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    let active = true;
    const loadCatalog = async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/library/sounds');
        const data = await res.json();
        if (active && Array.isArray(data.sounds)) {
          setCatalogSounds(data.sounds);
        }
      } catch {
        // Fallback offline curated sounds if offline before SW cache warms
        if (active) {
          setCatalogSounds([
            {
              id: 'lib_sub_kick_808',
              title: 'Obsidian 808 Sub Kick',
              category: 'drums',
              bpm: 120,
              durationSec: 1.2,
              sampleRate: 48000,
              synthPreset: 'kick-808',
              tags: ['808', 'sub'],
              license: 'CC0 Royalty-Free',
            },
            {
              id: 'lib_cinematic_whoosh',
              title: 'Cinematic Air Whoosh',
              category: 'fx',
              bpm: 0,
              durationSec: 2.2,
              sampleRate: 48000,
              synthPreset: 'sfx-whoosh',
              tags: ['transition', 'fx'],
              license: 'CC0 Royalty-Free',
            },
          ]);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadCatalog();
    return () => {
      active = false;
    };
  }, []);

  // Load community royalty-free sounds when authenticated
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(
      collection(db, 'cloudSounds'),
      (snap) => {
        const items: CloudSoundItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            ownerId: data.ownerId,
            title: data.title,
            category: data.category,
            bpm: Number(data.bpm || 0),
            durationSec: Number(data.durationSec || 1.5),
            sampleRate: Number(data.sampleRate || 48000),
            synthPreset: data.synthPreset || 'sfx-whoosh',
            tags: Array.isArray(data.tags) ? data.tags : [],
            license: 'CC0 Royalty-Free',
          };
        });
        setCommunitySounds(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'cloudSounds');
      }
    );
    return () => unsub();
  }, [user]);

  const handleDownloadWav = async (sound: CloudSoundItem) => {
    setDownloadingId(sound.id);
    try {
      const wavBlob = await renderSingleSoundWav(sound.synthPreset, sound.durationSec, sound.sampleRate);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sound.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-48kHz-24bit.wav`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingId(null);
    }
  };

  const handlePublishSound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !publishTitle.trim()) return;
    setPublishing(true);
    const id = `cs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'cloudSounds', id), {
        id,
        ownerId: user.uid,
        title: publishTitle.trim().slice(0, 100),
        category: publishCategory,
        bpm: 120,
        durationSec: 2.0,
        sampleRate: 48000,
        synthPreset: publishPreset,
        tags: ['custom', publishCategory],
        createdAt: serverTimestamp(),
      });
      setPublishTitle('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cloudSounds/${id}`);
    } finally {
      setPublishing(false);
    }
  };

  const allSounds = [...communitySounds, ...catalogSounds];
  const filtered = allSounds.filter((s) => {
    const catOk = category === 'all' || s.category === category;
    const q = search.trim().toLowerCase();
    const qOk =
      !q ||
      s.title.toLowerCase().includes(q) ||
      s.tags.some((t) => t.toLowerCase().includes(q)) ||
      s.category.toLowerCase().includes(q);
    return catOk && qOk;
  });

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            Royalty-Free Cloud Sound Library
          </h1>
          <p className="text-sm text-slate-400">
            Preview, download 24-bit 48 kHz WAV stems directly, or drop sounds straight into your active Studio workspace.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by sound, instrument, or tag..."
            className="w-full pl-9 pr-3.5 py-2 text-sm rounded-lg border border-white/10 bg-[#11151E] text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-1.5 p-1 rounded-lg bg-[#11151E] border border-white/10">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                category === c.id ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <span className="text-xs font-mono text-slate-400 tabular-nums">
          {filtered.length} CC0 Sounds Available
        </span>
      </div>

      {/* Sound Catalog Table */}
      <div className="rounded-xl border border-white/10 bg-[#11151E] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 rounded bg-white/5 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-white">No matching sounds found</p>
            <p className="text-xs text-slate-400">Clear your search filter or switch to All Sounds.</p>
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {filtered.map((sound) => (
              <div
                key={sound.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <button
                    type="button"
                    onClick={() => studioAudioEngine.previewPreset(sound.synthPreset, mastering)}
                    className="w-9 h-9 rounded-lg border border-white/15 bg-[#0A0D12] flex items-center justify-center text-amber-400 hover:border-amber-500 transition-colors shrink-0"
                    aria-label={`Preview ${sound.title}`}
                  >
                    <Play className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{sound.title}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="capitalize">{sound.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{sound.durationSec.toFixed(1)}s</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{Math.round(sound.sampleRate / 1000)} kHz</span>
                      <span aria-hidden="true">·</span>
                      <span>{sound.license}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={downloadingId === sound.id}
                    onClick={() => void handleDownloadWav(sound)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingId === sound.id ? 'Rendering...' : 'WAV'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddSoundToStudio(sound)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add to Studio
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Publish Custom Royalty-Free Sound (Authenticated) */}
      {user && (
        <form
          onSubmit={(e) => void handlePublishSound(e)}
          className="rounded-xl border border-white/10 bg-[#11151E] p-6 flex flex-col md:flex-row items-end gap-4"
        >
          <div className="flex-1 w-full space-y-1.5">
            <label className="block text-xs font-medium text-slate-400">
              Publish Custom CC0 Preset to Cloud Library
            </label>
            <input
              type="text"
              value={publishTitle}
              onChange={(e) => setPublishTitle(e.target.value)}
              placeholder="e.g. Subterranean Impact Sweep"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-white/10 bg-[#0A0D12] text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="w-full md:w-44 space-y-1.5">
            <label className="block text-xs font-medium text-slate-400">Category</label>
            <select
              value={publishCategory}
              onChange={(e) => setPublishCategory(e.target.value as CloudSoundItem['category'])}
              className="w-full px-3 py-2 text-sm rounded-lg border border-white/10 bg-[#0A0D12] text-white focus:outline-none focus:border-amber-500"
            >
              <option value="fx">Sound FX</option>
              <option value="drums">Drums</option>
              <option value="synth">Synth</option>
              <option value="foley">Foley</option>
              <option value="ambience">Ambience</option>
              <option value="vocal">Vocal</option>
            </select>
          </div>

          <div className="w-full md:w-48 space-y-1.5">
            <label className="block text-xs font-medium text-slate-400">Synthesis Engine</label>
            <select
              value={publishPreset}
              onChange={(e) => setPublishPreset(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-white/10 bg-[#0A0D12] text-white focus:outline-none focus:border-amber-500"
            >
              <option value="sfx-whoosh">Whoosh Sweep</option>
              <option value="sfx-impact">Deep Impact</option>
              <option value="sfx-riser">Tension Riser</option>
              <option value="kick-808">808 Sub Kick</option>
              <option value="warm-pad">Analog Warm Pad</option>
              <option value="fm-bell">FM Glass Bell</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={publishing || !publishTitle.trim()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-white text-slate-950 hover:bg-slate-200 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {publishing ? 'Publishing...' : 'Publish Sound'}
          </button>
        </form>
      )}
    </div>
  );
};
