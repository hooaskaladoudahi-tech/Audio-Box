import type { AudioProject, ProjectBackup, StudioTrack, VoiceNote } from '../types/audio';

const DB_NAME = 'audiobox_offline_db';
const DB_VERSION = 1;

function openOfflineDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('voiceNotes')) {
        db.createObjectStore('voiceNotes', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('tracks')) {
        db.createObjectStore('tracks', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('backups')) {
        db.createObjectStore('backups', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('syncQueue')) {
        db.createObjectStore('syncQueue', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putItem<T>(storeName: string, item: T): Promise<void> {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllItems<T>(storeName: string): Promise<T[]> {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function deleteItem(storeName: string, key: string): Promise<void> {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export const offlineCache = {
  async saveVoiceNote(note: VoiceNote): Promise<void> {
    await putItem('voiceNotes', note);
  },
  async getVoiceNotes(): Promise<VoiceNote[]> {
    const items = await getAllItems<VoiceNote>('voiceNotes');
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  async deleteVoiceNote(id: string): Promise<void> {
    await deleteItem('voiceNotes', id);
  },
  async saveProject(project: AudioProject): Promise<void> {
    await putItem('projects', project);
  },
  async getProjects(): Promise<AudioProject[]> {
    return getAllItems<AudioProject>('projects');
  },
  async saveTrack(track: StudioTrack): Promise<void> {
    await putItem('tracks', track);
  },
  async getTracksByProject(projectId: string): Promise<StudioTrack[]> {
    const all = await getAllItems<StudioTrack>('tracks');
    return all.filter((t) => t.projectId === projectId);
  },
  async deleteTrack(id: string): Promise<void> {
    await deleteItem('tracks', id);
  },
  async saveBackup(backup: ProjectBackup): Promise<void> {
    await putItem('backups', backup);
  },
  async getBackupsByProject(projectId: string): Promise<ProjectBackup[]> {
    const all = await getAllItems<ProjectBackup>('backups');
    return all
      .filter((b) => b.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async enqueueSync(op: { id: string; kind: 'note' | 'project' | 'track'; entityId: string; createdAt: string }): Promise<void> {
    await putItem('syncQueue', op);
  },
  async getSyncQueue(): Promise<Array<{ id: string; kind: 'note' | 'project' | 'track'; entityId: string; createdAt: string }>> {
    return getAllItems('syncQueue');
  },
  async clearSyncItem(id: string): Promise<void> {
    await deleteItem('syncQueue', id);
  },
};
