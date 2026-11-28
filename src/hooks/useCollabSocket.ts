import { useCallback, useEffect, useRef, useState } from 'react';
import type { CollaboratorPresence, MasteringSettings, StudioTrack, TimelineComment } from '../types/audio';

interface UseCollabSocketOptions {
  sessionId: string;
  userName: string;
  enabled: boolean;
  onRemoteState?: (data: { bpm?: number; tracks?: StudioTrack[]; mastering?: MasteringSettings }) => void;
  onRemoteTrackUpdate?: (trackId: string, track: Partial<StudioTrack>) => void;
}

const PALETTE = ['#F59E0B', '#38BDF8', '#34D399', '#A78BFA', '#FB7185'];

export function useCollabSocket({
  sessionId,
  userName,
  enabled,
  onRemoteState,
  onRemoteTrackUpdate,
}: UseCollabSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [collaborators, setCollaborators] = useState<CollaboratorPresence[]>([]);
  const [comments, setComments] = useState<TimelineComment[]>([]);
  const reconnectTimerRef = useRef<number | null>(null);

  const onRemoteStateRef = useRef(onRemoteState);
  const onRemoteTrackUpdateRef = useRef(onRemoteTrackUpdate);
  onRemoteStateRef.current = onRemoteState;
  onRemoteTrackUpdateRef.current = onRemoteTrackUpdate;

  const connect = useCallback(() => {
    if (!enabled || !sessionId || typeof window === 'undefined') return;
    if (!navigator.onLine) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      const color = PALETTE[Math.abs(userName.length) % PALETTE.length];
      ws.send(
        JSON.stringify({
          type: 'join',
          sessionId,
          userName,
          color,
        })
      );
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string);
        switch (msg.type) {
          case 'room:init':
            setClientId(msg.clientId || null);
            if (Array.isArray(msg.comments)) {
              setComments(msg.comments);
            }
            if (Array.isArray(msg.tracks) && msg.tracks.length > 0) {
              onRemoteStateRef.current?.({
                bpm: msg.bpm,
                tracks: msg.tracks,
                mastering: msg.mastering || undefined,
              });
            }
            break;
          case 'presence:update':
            if (Array.isArray(msg.users)) {
              setCollaborators(msg.users);
            }
            break;
          case 'state:sync':
            onRemoteStateRef.current?.({
              bpm: msg.bpm,
              tracks: msg.tracks,
              mastering: msg.mastering,
            });
            break;
          case 'track:update':
            if (msg.trackId && msg.track) {
              onRemoteTrackUpdateRef.current?.(msg.trackId, msg.track);
            }
            break;
          case 'comment:add':
            if (msg.comment) {
              setComments((prev) =>
                prev.some((c) => c.id === msg.comment.id) ? prev : [...prev, msg.comment]
              );
            }
            break;
        }
      } catch {
        // Ignore malformed payloads
      }
    };

    ws.onclose = () => {
      setConnected(false);
      wsRef.current = null;
      if (enabled && navigator.onLine) {
        reconnectTimerRef.current = window.setTimeout(connect, 2500);
      }
    };
  }, [enabled, sessionId, userName]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect]);

  const sendStateSync = useCallback(
    (payload: { bpm?: number; tracks?: StudioTrack[]; mastering?: MasteringSettings }) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'state:sync', ...payload }));
      }
    },
    []
  );

  const sendTrackUpdate = useCallback((trackId: string, track: Partial<StudioTrack>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'track:update', trackId, track }));
    }
  }, []);

  const sendFocusTrack = useCallback((activeTrackId: string | null) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'cursor:focus', activeTrackId }));
    }
  }, []);

  const addComment = useCallback(
    (timeSec: number, text: string) => {
      const comment: TimelineComment = {
        id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        author: userName,
        timeSec,
        text,
        createdAt: new Date().toISOString(),
      };
      setComments((prev) => [...prev, comment]);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'comment:add', comment }));
      }
    },
    [userName]
  );

  return {
    connected,
    clientId,
    collaborators,
    comments,
    sendStateSync,
    sendTrackUpdate,
    sendFocusTrack,
    addComment,
  };
}
