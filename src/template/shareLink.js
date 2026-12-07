import apiClient from './api';

// Short, hard-to-guess share link for a video (https://app.wezume.in/api/v/<token>).
// If the request fails, fall back to the old link so sharing never breaks.
export default async function getShareLink(videoId, fallback) {
  try {
    const res = await apiClient.get(`/api/share/video/${videoId}`);
    if (res?.data?.url) return res.data.url;
  } catch (e) {
    // use fallback below
  }
  return fallback;
}
