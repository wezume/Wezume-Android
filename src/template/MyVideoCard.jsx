// Home's "My Takes" card. Shows the user's video and where it is:
// Uploading 45% -> Analysing your speech -> Calculating AI score -> Ready, plus retry on a failed
// upload and the one-time "check your transcript" step. Reads the shared state in myVideo.js.
import React, { memo } from 'react';
import { View, Text, TouchableOpacity, ImageBackground, ActivityIndicator, StyleSheet } from 'react-native';
import Video from 'react-native-video';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import { useNavigation } from '@react-navigation/native';
import {
  useMyVideo, isBusy, localPreviewUri, retryUpload, discardFailedUpload, transcriptLooksGood,
} from './myVideo';

const C = {
  blue: '#1E9BD7', ink: '#0B1623', ink2: '#4A5A70', ink3: '#8B97A8',
  line: '#E5ECF3', card: '#FFFFFF', amber: '#B7791F', green: '#1E8E6E', red: '#C0392B',
};

const statusLine = (v) => {
  switch (v.status) {
    case 'uploading':  return { text: `Uploading ${v.progress || 0}%`, color: C.blue, busy: true };
    case 'processing': return { text: 'Analysing your speech…', color: C.amber, busy: true };
    case 'scoring':    return { text: 'Calculating your AI score…', color: C.amber, busy: true };
    case 'ready':      return { text: 'Ready', color: C.green, icon: 'check-circle' };
    case 'failed':     return { text: 'Upload did not finish', color: C.red, icon: 'error-outline' };
    case 'error':      return { text: 'We could not process this video', color: C.red, icon: 'error-outline' };
    default:           return null;
  }
};

const formatDate = (iso) => {
  if (!iso) return null;
  try { return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); }
  catch { return null; }
};

const Preview = memo(({ thumbnail, local }) => {
  if (thumbnail) return <ImageBackground source={{ uri: thumbnail }} style={styles.fill} resizeMode="cover" />;
  // Until the server makes a thumbnail, show the first frame of the recording on this phone
  if (local) return <Video source={{ uri: local }} style={styles.fill} resizeMode="cover" paused muted />;
  return (
    <View style={[styles.fill, styles.noThumb]}>
      <MaterialIcons name="videocam" size={26} color="#8B97A8" />
    </View>
  );
});

const MyVideoCard = ({ userId, firstName }) => {
  const navigation = useNavigation();
  const v = useMyVideo();
  const record = () => navigation.navigate('CameraPage', { userId });

  if (v.status === 'none') {
    return (
      <TouchableOpacity style={styles.recordTile} onPress={record} activeOpacity={0.8}>
        <MaterialIcons name="add" size={30} color={C.blue} />
        <Text style={styles.recordTileText}>Record{'\n'}Video</Text>
      </TouchableOpacity>
    );
  }

  const line = statusLine(v);
  const open = () => {
    if (v.status === 'failed') { retryUpload(); return; }
    if (v.status === 'ready' && v.uri) {
      navigation.navigate('MyVideoScreen', {
        videoId: v.videoId, userId: v.userId, uri: v.uri, thumbnail: v.thumbnail, firstName,
      });
      return;
    }
    if (v.status === 'error') { record(); return; }
    navigation.navigate('Transcribe'); // progress screen: steps, paused preview
  };

  const showTranscriptCheck = v.status === 'ready' && v.promptTranscript && !!v.transcription;

  return (
    <View>
      <TouchableOpacity style={styles.card} onPress={open} activeOpacity={0.85}>
        <View style={styles.tile}>
          <Preview thumbnail={v.thumbnail} local={localPreviewUri(v)} />
          {isBusy(v) && (
            <View style={styles.tileShade}>
              <ActivityIndicator color="#fff" />
            </View>
          )}
        </View>
        <View style={styles.info}>
          {line && (
            <View style={styles.statusRow}>
              {line.icon && <MaterialIcons name={line.icon} size={16} color={line.color} style={{ marginRight: 5 }} />}
              <Text style={[styles.statusText, { color: line.color }]}>{line.text}</Text>
            </View>
          )}
          {v.status === 'uploading' && (
            <View style={styles.bar}><View style={[styles.barFill, { width: `${v.progress || 0}%` }]} /></View>
          )}
          <Text style={styles.sub}>
            {v.status === 'uploading' ? 'You can keep using the app.'
              : isBusy(v) ? 'Usually about a minute. Tap to see the steps.'
              : v.status === 'ready' ? (formatDate(v.createdAt) ? `Recorded ${formatDate(v.createdAt)} · tap to play` : 'Tap to play')
              : v.status === 'failed' ? 'Your recording is saved on this phone.'
              : 'Please record a new take.'}
          </Text>
          {v.status === 'failed' && (
            <View style={styles.actions}>
              <TouchableOpacity style={styles.primary} onPress={retryUpload} activeOpacity={0.85}>
                <Text style={styles.primaryText}>Retry upload</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.ghost} onPress={discardFailedUpload} activeOpacity={0.85}>
                <Text style={styles.ghostText}>Discard</Text>
              </TouchableOpacity>
            </View>
          )}
          {v.status === 'error' && (
            <View style={styles.actions}>
              <TouchableOpacity style={styles.primary} onPress={record} activeOpacity={0.85}>
                <Text style={styles.primaryText}>Record again</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </TouchableOpacity>

      {showTranscriptCheck && (
        <View style={styles.check}>
          <Text style={styles.checkTitle}>Check your transcript</Text>
          <Text style={styles.checkText}>Recruiters search these words. Fix any names, skills or tools the AI heard wrong.</Text>
          <Text style={styles.checkQuote} numberOfLines={3}>“{v.transcription}”</Text>
          <View style={styles.actions}>
            <TouchableOpacity style={styles.primary} onPress={() => navigation.navigate('Transcribe', { editTranscript: true })} activeOpacity={0.85}>
              <Text style={styles.primaryText}>Check transcript</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ghost} onPress={transcriptLooksGood} activeOpacity={0.85}>
              <Text style={styles.ghostText}>Looks good</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  noThumb: { backgroundColor: '#E9EEF4', alignItems: 'center', justifyContent: 'center' },
  card: {
    flexDirection: 'row', backgroundColor: C.card, borderRadius: 14, padding: 10,
    borderWidth: 1, borderColor: C.line,
  },
  tile: { width: 72, height: 112, borderRadius: 10, overflow: 'hidden', backgroundColor: '#222' },
  tileShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, marginLeft: 12, justifyContent: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  statusText: { fontSize: 15, fontWeight: '700' },
  bar: { height: 6, borderRadius: 3, backgroundColor: C.line, marginTop: 8, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: C.blue },
  sub: { color: C.ink2, fontSize: 12, marginTop: 6, lineHeight: 16 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  primary: { backgroundColor: C.blue, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  primaryText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  ghost: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: C.line },
  ghostText: { color: C.ink2, fontSize: 13, fontWeight: '600' },
  check: {
    marginTop: 10, backgroundColor: '#FFF8E6', borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: '#F5DFA6',
  },
  checkTitle: { color: C.ink, fontSize: 15, fontWeight: '700' },
  checkText: { color: C.ink2, fontSize: 12, marginTop: 4, lineHeight: 16 },
  checkQuote: { color: C.ink, fontSize: 13, marginTop: 8, fontStyle: 'italic', lineHeight: 18 },
  recordTile: {
    width: 88, height: 118, borderRadius: 12, margin: 4,
    borderWidth: 1.5, borderColor: C.blue, borderStyle: 'dashed',
    backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  recordTileText: { color: C.blue, fontSize: 11, fontWeight: '700', textAlign: 'center', lineHeight: 16 },
});

export default MyVideoCard;
