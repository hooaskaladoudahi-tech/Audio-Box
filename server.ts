import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Server-side Gemini client with required telemetry User-Agent
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Curated Royalty-Free Cloud Sound Library (100% CC0 synthesizable + downloadable at 48kHz)
const CLOUD_SOUND_LIBRARY = [
  {
    id: 'lib_sub_kick_808',
    title: 'Obsidian 808 Sub Kick',
    category: 'drums',
    bpm: 120,
    key: 'C',
    durationSec: 1.2,
    sampleRate: 48000,
    synthPreset: 'kick-808',
    tags: ['808', 'sub', 'punchy'],
    license: 'CC0 Royalty-Free',
  },
  {
    id: 'lib_analog_snare',
    title: 'Crisp Studio Snare',
    category: 'drums',
    bpm: 120,
    key: 'N/A',
    durationSec: 0.65,
    sampleRate: 48000,
    synthPreset: 'snare-crisp',
    tags: ['snare', 'acoustic-hybrid', 'tight'],
    license: 'CC0 Royalty-Free',
  },
  {
    id: 'lib_warm_pad_cmin',
    title: 'Tape Warmth Pad (Cm)',
    category: 'synth',
    bpm: 92,
    key: 'Cm',
    durationSec: 4.0,
    sampleRate: 48000,
    synthPreset: 'warm-pad',
    tags: ['pad', 'analog', 'ambient'],
    license: 'CC0 Royalty-Free',
  },
  {
    id: 'lib_fm_glass_arp',
    title: 'FM Bell Pluck Loop',
    category: 'synth',
    bpm: 118,
    key: 'Am',
    durationSec: 2.0,
    sampleRate: 48000,
    synthPreset: 'fm-bell',
    tags: ['fm', 'pluck', 'melodic'],
    license: 'CC0 Royalty-Free',
  },
  {
    id: 'lib_cinematic_whoosh',
    title: 'Cinematic Air Whoosh',
    category: 'fx',
    bpm: 0,
    key: 'N/A',
    durationSec: 2.2,
    sampleRate: 48000,
    synthPreset: 'sfx-whoosh',
    tags: ['transition', 'whoosh', 'trailer'],
    license: 'CC0 Royalty-Free',
  },
  {
    id: 'lib_sub_impact_hit',
    title: 'Deep Sub Impact Drop',
    category: 'fx',
    bpm: 0,
    key: 'C',
    durationSec: 2.5,
    sampleRate: 48000,
    synthPreset: 'sfx-impact',
    tags: ['impact', 'cinema', 'boom'],
    license: 'CC0 Royalty-Free',
  },
  {
    id: 'lib_rain_foley',
    title: 'Night Studio Rain Bed',
    category: 'ambience',
    bpm: 0,
    key: 'N/A',
    durationSec: 4.5,
    sampleRate: 48000,
    synthPreset: 'sfx-rain',
    tags: ['rain', 'texture', 'lofi'],
    license: 'CC0 Royalty-Free',
  },
  {
    id: 'lib_vinyl_dust',
    title: 'Warm Vinyl Crackle Bed',
    category: 'foley',
    bpm: 85,
    key: 'N/A',
    durationSec: 4.0,
    sampleRate: 48000,
    synthPreset: 'sfx-vinyl',
    tags: ['vinyl', 'tape', 'foley'],
    license: 'CC0 Royalty-Free',
  },
  {
    id: 'lib_ui_glass_tap',
    title: 'Precision Tactile Click',
    category: 'foley',
    bpm: 0,
    key: 'N/A',
    durationSec: 0.35,
    sampleRate: 48000,
    synthPreset: 'sfx-click',
    tags: ['ui', 'foley', 'minimal'],
    license: 'CC0 Royalty-Free',
  },
  {
    id: 'lib_vocal_formant_pad',
    title: 'Choir Formant Air (F)',
    category: 'vocal',
    bpm: 100,
    key: 'F',
    durationSec: 3.5,
    sampleRate: 48000,
    synthPreset: 'vocal-formant',
    tags: ['vocal', 'choir', 'ethereal'],
    license: 'CC0 Royalty-Free',
  },
  {
    id: 'lib_acid_bass_line',
    title: '303 Resonant Sub Bass',
    category: 'synth',
    bpm: 128,
    key: 'Em',
    durationSec: 2.0,
    sampleRate: 48000,
    synthPreset: 'acid-303',
    tags: ['bass', 'electronic', 'club'],
    license: 'CC0 Royalty-Free',
  },
  {
    id: 'lib_riser_sweep',
    title: 'Harmonic Tension Riser',
    category: 'fx',
    bpm: 124,
    key: 'N/A',
    durationSec: 3.2,
    sampleRate: 48000,
    synthPreset: 'sfx-riser',
    tags: ['riser', 'build', 'edm'],
    license: 'CC0 Royalty-Free',
  },
];

// Real-Time WebSocket Collaborative Rooms
interface CollabClient {
  ws: WebSocket;
  clientId: string;
  userName: string;
  color: string;
  activeTrackId?: string;
}

interface CollabRoomState {
  sessionId: string;
  bpm: number;
  tracks: unknown[];
  mastering: Record<string, unknown> | null;
  comments: Array<{ id: string; author: string; timeSec: number; text: string; createdAt: string }>;
  clients: Map<string, CollabClient>;
}

const collabRooms = new Map<string, CollabRoomState>();

function getOrCreateRoom(sessionId: string): CollabRoomState {
  let room = collabRooms.get(sessionId);
  if (!room) {
    room = {
      sessionId,
      bpm: 112,
      tracks: [],
      mastering: null,
      comments: [],
      clients: new Map(),
    };
    collabRooms.set(sessionId, room);
  }
  return room;
}

function broadcastToRoom(room: CollabRoomState, payload: Record<string, unknown>, excludeClientId?: string) {
  const serialized = JSON.stringify(payload);
  for (const [cid, client] of room.clients.entries()) {
    if (cid !== excludeClientId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function broadcastPresence(room: CollabRoomState) {
  const users = Array.from(room.clients.values()).map((c) => ({
    clientId: c.clientId,
    userName: c.userName,
    color: c.color,
    activeTrackId: c.activeTrackId ?? null,
  }));
  broadcastToRoom(room, { type: 'presence:update', users });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // 1. Cloud Sound Library Catalog
  app.get('/api/library/sounds', (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.toLowerCase().trim() : '';

    const items = CLOUD_SOUND_LIBRARY.filter((item) => {
      const catMatch = category === 'all' || item.category === category;
      const queryMatch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        item.category.toLowerCase().includes(q);
      return catMatch && queryMatch;
    });

    res.json({ sounds: items, total: items.length });
  });

  // 2. AI-Driven Mixing & Quick Mastering (Server-side Gemini 4 Hydrogen)
  app.post('/api/ai/master', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
    }

    try {
      const { projectTitle, targetProfile, bpm, tracks } = req.body as {
        projectTitle?: string;
        targetProfile?: string;
        bpm?: number;
        tracks?: Array<{ name: string; type: string; volume: number; eqLow: number; eqMid: number; eqHigh: number }>;
      };

      const trackSummary = (tracks ?? [])
        .map(
          (t) =>
            `${t.name} (${t.type}): vol=${t.volume.toFixed(2)}, eq=[${t.eqLow}, ${t.eqMid}, ${t.eqHigh}]`
        )
        .join('; ');

      const prompt = `You are a Grammy-level mastering audio engineer. Analyze this Audio Box project and output calibrated Web Audio DSP mastering parameters.
Project: "${projectTitle || 'Untitled Mix'}"
BPM: ${bpm || 112}
Target Mastering Profile: ${targetProfile || 'streaming-14'}
Tracks: ${trackSummary || 'Voice + Synth + Drums balanced mix'}

Return precise DSP values within safe bounds:
- eqLowGain: -12 to +12 dB (100 Hz low shelf)
- eqMidGain: -12 to +12 dB (1 kHz presence)
- eqHighGain: -12 to +12 dB (8 kHz air)
- compThreshold: -40 to -4 dB
- compRatio: 1.5 to 12
- stereoWidth: 0.5 to 1.6
- limiterCeiling: -3 to -0.1 dBFS
- warmth: 0.0 to 0.8 (analog harmonic saturation)
- predictedLufs: realistic target LUFS string (e.g. "-14.0 LUFS")
- presetName: concise 2-3 word preset title
- engineeringNotes: 2 concise sentences explaining the tonal and dynamic decisions.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              eqLowGain: { type: Type.NUMBER },
              eqMidGain: { type: Type.NUMBER },
              eqHighGain: { type: Type.NUMBER },
              compThreshold: { type: Type.NUMBER },
              compRatio: { type: Type.NUMBER },
              stereoWidth: { type: Type.NUMBER },
              limiterCeiling: { type: Type.NUMBER },
              warmth: { type: Type.NUMBER },
              predictedLufs: { type: Type.STRING },
              presetName: { type: Type.STRING },
              engineeringNotes: { type: Type.STRING },
            },
            required: [
              'eqLowGain',
              'eqMidGain',
              'eqHighGain',
              'compThreshold',
              'compRatio',
              'stereoWidth',
              'limiterCeiling',
              'warmth',
              'predictedLufs',
              'presetName',
              'engineeringNotes',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);
      return res.json({ mastering: parsed });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI mastering failed';
      return res.status(500).json({ error: message });
    }
  });

  // 3. AI Voice Note Organization & Summary
  app.post('/api/ai/organize-note', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
    }

    try {
      const { transcript, currentTitle, durationSec } = req.body as {
        transcript?: string;
        currentTitle?: string;
        durationSec?: number;
      };

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Organize this voice note into a clean studio title, folder, tags, and concise summary.
Current title: ${currentTitle || 'Untitled Voice Note'}
Duration: ${durationSec ?? 0}s
Notes / Transcript: ${transcript || 'Quick voice memo recorded in Audio Box.'}
Choose folder strictly from: ["Ideas", "Meetings", "Vocals", "Field Foley", "Songwriting"].`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              folder: { type: Type.STRING },
              tags: { type: Type.ARRAY, items: { type: Type.STRING } },
              summary: { type: Type.STRING },
            },
            required: ['title', 'folder', 'tags', 'summary'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '').trim());
      return res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI note organization failed';
      return res.status(500).json({ error: message });
    }
  });

  // 4. Official Website Desktop Installer / Launcher Downloads (Windows & macOS)
  app.get('/api/download/:target', (req, res) => {
    const target = req.params.target;
    const appOrigin =
      process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL
        : `${req.protocol}://${req.get('host')}`;

    if (target === 'windows-x64' || target === 'windows-arm64') {
      const arch = target === 'windows-arm64' ? 'ARM64' : 'x64';
      const batScript = `@echo off
title Audio Box Desktop Installer (${arch})
echo ============================================================
echo   Audio Box Studio — Windows ${arch} Desktop Launcher
echo ============================================================
echo.
echo Launching Audio Box in native standalone desktop app mode...
set "URL=${appOrigin}/?view=studio"
if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (
  start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --app=%URL%
) else if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (
  start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --app=%URL%
) else (
  start "" "%URL%"
)
echo Done. You can pin Audio Box to your Windows Taskbar from the window menu.
pause
`;
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="AudioBox-Setup-Windows-${arch}.bat"`);
      return res.send(batScript);
    }

    if (target === 'macos-universal') {
      const macScript = `#!/bin/bash
# Audio Box Studio — macOS Universal (Apple Silicon & Intel) Launcher
APP_URL="${appOrigin}/?view=studio"
echo "Launching Audio Box Studio (macOS Universal)..."
if [ -d "/Applications/Google Chrome.app" ]; then
  open -na "Google Chrome" --args --app="$APP_URL"
elif [ -d "/Applications/Microsoft Edge.app" ]; then
  open -na "Microsoft Edge" --args --app="$APP_URL"
else
  open "$APP_URL"
fi
`;
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', 'attachment; filename="AudioBox-macOS-Universal.command"');
      return res.send(macScript);
    }

    if (target === 'linux-appimage') {
      const shScript = `#!/usr/bin/env bash
# Audio Box Studio — Linux Desktop Launcher
APP_URL="${appOrigin}/?view=studio"
if command -v google-chrome >/dev/null 2>&1; then
  google-chrome --app="$APP_URL" &
elif command -v chromium >/dev/null 2>&1; then
  chromium --app="$APP_URL" &
else
  xdg-open "$APP_URL" &
fi
`;
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', 'attachment; filename="AudioBox-Linux-Launcher.sh"');
      return res.send(shScript);
    }

    return res.status(404).json({ error: 'Unknown installer target' });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'audio-box', timestamp: new Date().toISOString() });
  });

  const server = http.createServer(app);

  // Attach Real-Time Collaborative WebSocket Server on /ws
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws) => {
    const clientId = crypto.randomUUID().slice(0, 8);
    let currentRoom: CollabRoomState | null = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          sessionId?: string;
          userName?: string;
          color?: string;
          bpm?: number;
          tracks?: unknown[];
          track?: Record<string, unknown>;
          trackId?: string;
          mastering?: Record<string, unknown>;
          comment?: { id: string; author: string; timeSec: number; text: string; createdAt: string };
          activeTrackId?: string | null;
        };

        if (msg.type === 'join' && msg.sessionId) {
          if (currentRoom) {
            currentRoom.clients.delete(clientId);
            broadcastPresence(currentRoom);
          }
          currentRoom = getOrCreateRoom(msg.sessionId);
          currentRoom.clients.set(clientId, {
            ws,
            clientId,
            userName: (msg.userName || 'Engineer').slice(0, 40),
            color: msg.color || '#F59E0B',
          });

          ws.send(
            JSON.stringify({
              type: 'room:init',
              clientId,
              sessionId: currentRoom.sessionId,
              bpm: currentRoom.bpm,
              tracks: currentRoom.tracks,
              mastering: currentRoom.mastering,
              comments: currentRoom.comments,
            })
          );
          broadcastPresence(currentRoom);
          return;
        }

        if (!currentRoom) return;

        switch (msg.type) {
          case 'state:sync':
            if (typeof msg.bpm === 'number') currentRoom.bpm = msg.bpm;
            if (Array.isArray(msg.tracks)) currentRoom.tracks = msg.tracks;
            if (msg.mastering) currentRoom.mastering = msg.mastering;
            broadcastToRoom(
              currentRoom,
              {
                type: 'state:sync',
                senderId: clientId,
                bpm: currentRoom.bpm,
                tracks: currentRoom.tracks,
                mastering: currentRoom.mastering,
              },
              clientId
            );
            break;

          case 'track:update':
            if (msg.track && msg.trackId) {
              broadcastToRoom(
                currentRoom,
                {
                  type: 'track:update',
                  senderId: clientId,
                  trackId: msg.trackId,
                  track: msg.track,
                },
                clientId
              );
            }
            break;

          case 'cursor:focus': {
            const client = currentRoom.clients.get(clientId);
            if (client) {
              client.activeTrackId = msg.activeTrackId || undefined;
              broadcastPresence(currentRoom);
            }
            break;
          }

          case 'comment:add':
            if (msg.comment) {
              const exists = currentRoom.comments.some((c) => c.id === msg.comment!.id);
              if (!exists) {
                currentRoom.comments = [...currentRoom.comments.slice(-49), msg.comment];
                broadcastToRoom(
                  currentRoom,
                  { type: 'comment:add', senderId: clientId, comment: msg.comment },
                  clientId
                );
              }
            }
            break;
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      if (currentRoom) {
        currentRoom.clients.delete(clientId);
        broadcastPresence(currentRoom);
      }
    });
  });

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Audio Box server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Audio Box server:', err);
  process.exit(1);
});
