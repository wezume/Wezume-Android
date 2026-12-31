// Cache + prefetch for the first page of the Discover "For you" feed, so the
// screen can show instantly (stale-while-revalidate) and thumbnails are
// already on disk. Everything here is best-effort: any failure is swallowed
// and the screen falls back to its normal network fetch.
import { Image } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import apiClient from './api';

// Bump the suffix if the cached shape ever changes.
const CACHE_KEY = 'discoverFirstPage_v1';

export const DISCOVER_PAGE_SIZE = 21;

let warming = false;

export const extractVideos = (res) =>
  Array.isArray(res?.data?.videos) ? res.data.videos
    : Array.isArray(res?.data) ? res.data : [];

export const formatVideos = (list) =>
  (Array.isArray(list) ? list : [])
    .filter(v => v.thumbnail)
    .map(v => ({
      id:          v.id,
      userId:      v.userId,
      uri:         v.videoUrl || v.uri,
      firstName:   v.firstname || v.firstName || '',
      thumbnail:   v.thumbnail,
      confidence:  v.confidence ?? null,
      createdAt:   v.createdAt || null,
      duration:    v.duration  || null,
      link:        v.links     || null,
      email:       v.email     || '',
      phoneNumber: v.phoneNumber || v.phonenumber || '',
    }));

// True when both lists show the same videos with the same thumbnails.
export const sameVideos = (a, b) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
  a.every((v, i) => v.id === b[i].id && v.thumbnail === b[i].thumbnail);

export const prefetchThumbnails = (videos) => {
  (videos || []).slice(0, DISCOVER_PAGE_SIZE).forEach(v => {
    if (!v?.thumbnail) return;
    try {
      Image.prefetch(v.thumbnail).catch(() => {});
    } catch (e) {
      // ignore: prefetch is only an optimisation
    }
  });
};

export const loadCachedFirstPage = async () => {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.videos) && parsed.videos.length ? parsed.videos : null;
  } catch (e) {
    return null;
  }
};

// Set when something changes what Discover should list (e.g. the Private switch). Discover
// refreshes on its next focus instead of showing the saved first page.
let discoverStale = false;
export const markDiscoverStale = () => {
  discoverStale = true;
  AsyncStorage.removeItem(CACHE_KEY).catch(() => {});
};
export const takeDiscoverStale = () => {
  const was = discoverStale;
  discoverStale = false;
  return was;
};

export const saveFirstPage = async (videos) => {
  if (!Array.isArray(videos) || videos.length === 0) return; // never cache an empty/failed page
  try {
    await AsyncStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), videos: videos.slice(0, DISCOVER_PAGE_SIZE) }),
    );
  } catch (e) {
    // ignore: cache is optional
  }
};

// Fire-and-forget: fetch page 1 of "For you", save it and prefetch its
// thumbnails, so Discover opens instantly later. Only runs for a logged-in
// user (no token => no request, so it can never trigger the 401/"session
// expired" handling by itself).
export const warmDiscoverCache = async () => {
  if (warming) return;
  warming = true;
  try {
    const token = await AsyncStorage.getItem('userToken');
    if (!token) return;
    const res = await apiClient.post('/api/videos/filter', { page: 0, size: DISCOVER_PAGE_SIZE });
    const formatted = formatVideos(extractVideos(res));
    await saveFirstPage(formatted);
    prefetchThumbnails(formatted);
  } catch (e) {
    // ignore: Discover will fetch normally when opened
  } finally {
    warming = false;
  }
};
