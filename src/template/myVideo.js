// One shared "my video" state for the whole app: upload, processing status, transcript check
// and delete all go through here, and Home, My Takes and the progress screen all read it.
// Before this, each screen kept its own copy and they disagreed (missing banner, empty player,
// deleted video still showing until re-login).
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import notifee from '@notifee/react-native';
import apiClient from './api';
import { markDiscoverStale } from './discoverCache';

// status: none | uploading | failed (upload did not finish, can retry) | processing | scoring
//         | ready | error (server could not process it)
const EMPTY = {
  status: 'none', userId: null, videoId: null, uri: null, thumbnail: null, createdAt: null,
  transcription: '', progress: 0,
  localUri: null,        // the recording on this phone, kept until the upload succeeds
  upload: null,          // what startUpload was called with, for retry
  promptTranscript: false, // ask the user to check the transcript (only for a fresh upload)
};
const BUSY = ['uploading', 'processing', 'scoring'];
const POLL_MS = 4000;
const storageKey = (userId) => `myVideo_v1_${userId}`;

let state = EMPTY;
const listeners = new Set();
let pollTimer = null;

const persist = () => {
  if (!state.userId) return;
  AsyncStorage.setItem(storageKey(state.userId), JSON.stringify({ ...state, progress: 0 })).catch(() => {});
};

const set = (patch, save = true) => {
  state = { ...state, ...patch };
  listeners.forEach(l => l(state));
  if (save) persist();
};

export const getMyVideo = () => state;
export const isBusy = (s = state) => BUSY.includes(s.status);

export function useMyVideo() {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    return () => { listeners.delete(setS); };
  }, []);
  return s;
}

const fromServer = (status) => {
  if (status === 'PROCESSING') return 'processing';
  if (status === 'SCORING') return 'scoring';
  if (status === 'ERROR') return 'error';
  return 'ready'; // READY, and old videos without a status
};

const fileUri = (path) =>
  Platform.OS === 'android' && path && !path.startsWith('file://') ? `file://${path}` : path;
export const localPreviewUri = (s = state) => fileUri(s.localUri);

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
}

async function notifyReady() {
  if (AppState.currentState === 'active') return; // the card on screen already says it
  try {
    await notifee.displayNotification({
      title: 'Your video is ready',
      body: 'See your AI review and check your transcript.',
      android: { channelId: 'owner-channel', pressAction: { id: 'default' } },
    });
  } catch (_) {}
}

async function pollOnce() {
  const { videoId } = state;
  if (!videoId) return;
  try {
    const res = await apiClient.get(`/api/videos/processing-status/${videoId}`);
    if (state.videoId !== videoId) return; // deleted / replaced meanwhile
    const st = fromServer(res.data?.status);
    if (st === 'ready' || st === 'error') {
      stopPolling();
      await loadMyVideo(state.userId); // video url, thumbnail and transcript
      if (st === 'ready') notifyReady();
      return;
    }
    const patch = {};
    if (st !== state.status) patch.status = st;
    if (res.data?.transcription && res.data.transcription !== state.transcription) {
      patch.transcription = res.data.transcription;
    }
    if (Object.keys(patch).length) set(patch);
  } catch (e) {
    if (e?.response?.status === 404) { // video no longer exists
      stopPolling();
      set({ ...EMPTY, userId: state.userId });
    }
  }
}

function ensurePolling() {
  if (pollTimer || !state.videoId || !['processing', 'scoring'].includes(state.status)) return;
  pollTimer = setInterval(pollOnce, POLL_MS);
  pollOnce();
}

// Timers stop while the app is in the background; check right away when it comes back.
AppState.addEventListener('change', (s) => {
  if (s === 'active' && ['processing', 'scoring'].includes(state.status)) {
    stopPolling();
    ensurePolling();
  }
});

/** Load (or refresh) the signed-in user's video. Safe to call often (e.g. on every Home focus). */
export async function loadMyVideo(userId) {
  if (!userId) return;
  userId = Number(userId);
  if (state.userId !== userId) {
    // another user (or first call): show what we saved last time right away
    stopPolling();
    let saved = null;
    try { saved = JSON.parse(await AsyncStorage.getItem(storageKey(userId)) || 'null'); } catch (_) {}
    if (saved && saved.userId === userId) {
      // an upload cut off by the app closing can be retried, not resumed
      if (saved.status === 'uploading') saved.status = 'failed';
      set({ ...EMPTY, ...saved, progress: 0 }, false);
    } else {
      set({ ...EMPTY, userId }, false);
    }
    AsyncStorage.removeItem('pendingVideoProcessing').catch(() => {}); // old banner flag
  }
  if (state.status === 'uploading') return; // the upload in progress owns the state

  try {
    const res = await apiClient.get(`/api/videos/user/${userId}`);
    const d = res.data || {};
    const id = d.videoId ?? d.id;
    if (!id) return;
    if (state.status === 'failed' && state.videoId !== id) return; // keep the retry card
    const same = state.videoId === id;
    set({
      status: fromServer(d.processingStatus),
      videoId: id,
      uri: d.videoUrl || null,
      thumbnail: d.thumbnail || null,
      createdAt: d.createdAt || null,
      transcription: d.transcription || '',
      localUri: same ? state.localUri : null,
      upload: same ? state.upload : null,
      promptTranscript: same ? state.promptTranscript : false,
    });
    ensurePolling();
  } catch (e) {
    if (e?.response?.status === 404 && state.status !== 'failed') {
      stopPolling();
      set({ ...EMPTY, userId });
    }
  }
}

/** Upload a recording. Runs here, not in a screen, so the user can leave right away. */
export async function startUpload({ localPath, userId, jobId, roleCode, college }) {
  const upload = { localPath, userId: Number(userId), jobId, roleCode, college };
  stopPolling();
  set({ ...EMPTY, userId: Number(userId), status: 'uploading', localUri: localPath, upload, promptTranscript: true });

  const form = new FormData();
  form.append('file', { uri: fileUri(localPath), type: 'video/mp4', name: `${Date.now()}.mp4` });
  form.append('userId', String(userId));
  form.append('jobId', String(jobId));
  form.append('roleCode', String(roleCode));
  form.append('college', String(college));

  try {
    const res = await apiClient.post('/api/videos/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 600000,
      onUploadProgress: (e) => {
        if (!e.total) return;
        // Android counts bytes handed to the network layer, so hold below 100 until the server answers
        const p = Math.min(95, Math.round((e.loaded / e.total) * 100));
        if (p !== state.progress) set({ progress: p }, false);
      },
    });
    const v = res.data;
    if (!v?.id) throw new Error('Unexpected server response');
    set({ status: 'processing', videoId: v.id, progress: 100, transcription: '' });
    markDiscoverStale();
    ensurePolling();
  } catch (e) {
    set({ status: 'failed', progress: 0 });
  }
}

export function retryUpload() {
  if (state.upload) startUpload(state.upload);
}

/** Give up on a failed upload and show whatever the server has. */
export function discardFailedUpload() {
  const { userId } = state;
  set({ ...EMPTY, userId });
  loadMyVideo(userId);
}

/** Delete the user's video; every screen updates at once. Throws if the server refuses. */
export async function deleteMyVideo(userId) {
  const uid = Number(userId || state.userId);
  await apiClient.delete(`/api/videos/delete/${uid}`);
  stopPolling();
  set({ ...EMPTY, userId: uid });
  AsyncStorage.multiRemove([
    'videoId', 'cachedVideoData', 'cachedMyVideo', `cachedMyVideo_${uid}`, 'pendingVideoProcessing',
  ]).catch(() => {});
  markDiscoverStale();
}

/** Save an edited transcript (it feeds recruiter search). */
export async function saveTranscript(text) {
  await apiClient.put(`/api/videos/${state.userId}/transcription`, { transcription: text },
    { headers: { 'Content-Type': 'application/json' } });
  set({ transcription: text, promptTranscript: false });
}

export function transcriptLooksGood() {
  set({ promptTranscript: false });
}
