import { NativeModules } from 'react-native';

// Screens that play videos. On these, Android blocks screenshots/recording (they come out
// black) and iOS covers the app while the screen is being recorded. Other screens are untouched,
// so users can still screenshot their profile, scores, etc.
const PLAYBACK_ROUTES = new Set([
  'FilterSwipe', 'HomeSwipe', 'MySwipe', 'RoleSwipe', 'TrendSwipe', 'LikeSwipe',
  'VideoScreen', 'home1', 'MyVideoScreen', 'Transcribe',
]);

let secureOn = false;

// Called by the NavigationContainer on every screen change (App.jsx).
export function updateSecureScreen(routeName) {
  const want = PLAYBACK_ROUTES.has(routeName);
  if (want === secureOn) return;
  secureOn = want;
  const mod = NativeModules.SecureScreen;
  if (!mod) return; // older native build without the module: do nothing
  if (want) mod.enable();
  else mod.disable();
}
