// Progress screen for the user's own video: upload %, the processing steps, a paused preview,
// transcript check / edit and the AI review button. All data comes from the shared state in
// myVideo.js, so this screen, Home and My Takes always agree.
import React, { useState, useEffect, useCallback, memo } from 'react';
import {
  View, StyleSheet, TouchableOpacity, TouchableWithoutFeedback,
  Text, ActivityIndicator, Modal, TextInput,
  Alert, Platform, StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useIsFocused } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Video from 'react-native-video';
import LinearGradient from 'react-native-linear-gradient';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import {
  useMyVideo, loadMyVideo, localPreviewUri, retryUpload, discardFailedUpload,
  saveTranscript, transcriptLooksGood,
} from './myVideo';

const INK = '#0B1623';

const STAGES = [
  { key: 'uploading',  label: 'Uploading video',        icon: 'cloud-upload' },
  { key: 'processing', label: 'Analysing your speech',  icon: 'mic' },
  { key: 'scoring',    label: 'Calculating AI score',   icon: 'auto-awesome' },
  { key: 'ready',      label: 'AI score ready',         icon: 'check-circle' },
];
const stageIndex = (status) => Math.max(0, STAGES.findIndex(st => st.key === status));

const StageRow = ({ label, icon, state }) => {
  const color = state === 'done' ? '#4CD964'
              : state === 'active' ? '#FFC93A'
              : 'rgba(255,255,255,0.25)';
  return (
    <View style={stageStyles.row}>
      {state === 'active'
        ? <ActivityIndicator size="small" color={color} style={stageStyles.icon} />
        : <MaterialIcons name={state === 'done' ? 'check-circle' : icon} size={20} color={color} style={stageStyles.icon} />}
      <Text style={[stageStyles.label, { color }]}>{label}</Text>
    </View>
  );
};

const stageStyles = StyleSheet.create({
  row:   { flexDirection: 'row', alignItems: 'center', marginVertical: 6 },
  icon:  { width: 24, marginRight: 10 },
  label: { fontSize: 15, fontWeight: '600' },
});

// Starts paused (tap to play) and pauses when the screen is not visible, so audio never
// plays on its own or behind another screen.
const VideoPlayer = memo(({ uri, paused }) => {
  const [started, setStarted] = useState(false);
  return (
    <View style={styles.videoWrap}>
      <Video source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" controls={started} paused={paused || !started} />
      {!started && (
        <TouchableOpacity style={styles.playOverlay} onPress={() => setStarted(true)} activeOpacity={0.8}>
          <MaterialIcons name="play-circle-filled" size={68} color="rgba(255,255,255,0.92)" />
        </TouchableOpacity>
      )}
    </View>
  );
});

const TranscribeScreen = () => {
  const navigation = useNavigation();
  const route      = useRoute();
  const isFocused  = useIsFocused();
  const v          = useMyVideo();
  const [isModalVisible, setModalVisible] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  // Opened from somewhere before the shared state was loaded (e.g. right after app start)
  useEffect(() => {
    if (v.userId) return;
    AsyncStorage.getItem('userId').then(id => { if (id) loadMyVideo(id); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openEditor = useCallback(() => {
    setDraft(v.transcription || '');
    setModalVisible(true);
  }, [v.transcription]);

  // Home's "Check transcript" button opens the editor straight away
  useEffect(() => {
    if (route.params?.editTranscript && v.transcription) openEditor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.editTranscript]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      await saveTranscript(draft);
      setModalVisible(false);
      Alert.alert('Saved', 'Transcript updated.');
    } catch {
      Alert.alert('Error', 'Could not save the transcript. Please try again.');
    } finally {
      setSaving(false);
    }
  }, [draft]);

  const goHome = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.reset({ index: 0, routes: [{ name: 'HomeScreen' }] });
  }, [navigation]);

  const goAIReview = useCallback(() => {
    navigation.navigate('Test', { videoId: v.videoId, userId: v.userId, thumbnailUrl: v.thumbnail });
  }, [navigation, v.videoId, v.userId, v.thumbnail]);

  if (!v.userId) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator size="large" color="#fff" />
      </View>
    );
  }

  const isReady   = v.status === 'ready';
  const failed    = v.status === 'failed';
  const errored   = v.status === 'error';
  const current   = stageIndex(v.status);
  const playUri   = (isReady && v.uri) || localPreviewUri(v) || v.uri;
  const showCheck = isReady && v.promptTranscript && !!v.transcription;

  return (
    <LinearGradient colors={['#03152A', '#0B2138', '#1A3550']} style={styles.flex}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <SafeAreaView style={styles.flex}>

        {/* Top chrome */}
        <View style={styles.topChrome}>
          <TouchableOpacity style={styles.glassBtn} onPress={goHome} activeOpacity={0.8}>
            <MaterialIcons name="arrow-back" size={20} color="#fff" />
          </TouchableOpacity>
          <View style={styles.wezumeBadge}>
            <MaterialIcons name="mic" size={13} color="#fff" />
            <Text style={styles.wezumeBadgeText}>my take</Text>
          </View>
        </View>

        {/* Video: your recording right away, the processed one when ready */}
        {playUri && v.status !== 'none'
          ? <VideoPlayer key={playUri} uri={playUri} paused={!isFocused} />
          : (
            <View style={styles.noVideoWrap}>
              <MaterialIcons name="videocam-off" size={52} color="rgba(255,255,255,0.35)" />
              <Text style={styles.noVideoText}>No video yet</Text>
            </View>
          )}

        {/* Steps */}
        {v.status !== 'none' && (
          <View style={styles.processingCard}>
            <Text style={styles.processingTitle}>
              {isReady ? 'All done!' : failed ? 'Upload did not finish' : errored ? 'Something went wrong' : 'Processing your video…'}
            </Text>
            {failed || errored ? (
              <>
                <Text style={styles.cardText}>
                  {failed ? 'Your recording is saved on this phone. Check your connection and retry.'
                          : 'We could not process this video. Please record a new take.'}
                </Text>
                <View style={styles.rowBtns}>
                  {failed ? (
                    <>
                      <TouchableOpacity style={styles.secondaryBtn} onPress={retryUpload} activeOpacity={0.8}>
                        <MaterialIcons name="refresh" size={18} color="#FFC93A" />
                        <Text style={[styles.secondaryBtnText, { color: '#FFC93A' }]}>Retry upload</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.secondaryBtn} onPress={() => { discardFailedUpload(); goHome(); }} activeOpacity={0.8}>
                        <Text style={styles.secondaryBtnText}>Discard</Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <TouchableOpacity style={styles.secondaryBtn} onPress={() => navigation.navigate('CameraPage', { userId: v.userId })} activeOpacity={0.8}>
                      <MaterialIcons name="videocam" size={18} color="#FFC93A" />
                      <Text style={[styles.secondaryBtnText, { color: '#FFC93A' }]}>Record again</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </>
            ) : (
              STAGES.map((st, i) => {
                const state = isReady || i < current ? 'done' : i === current ? 'active' : 'pending';
                const label = st.key === 'uploading' && v.status === 'uploading'
                  ? `Uploading video… ${v.progress || 0}%` : st.label;
                return <StageRow key={st.key} label={label} icon={st.icon} state={state} />;
              })
            )}
            {!isReady && !failed && !errored && (
              <Text style={styles.hint}>You can leave this screen. Home shows the progress.</Text>
            )}
          </View>
        )}

        {/* Transcript check: recruiters search by these words */}
        {showCheck && (
          <View style={styles.processingCard}>
            <Text style={styles.processingTitle}>Check your transcript</Text>
            <Text style={styles.cardText}>
              Recruiters find you by the words you said. Fix any names, skills or tools the AI heard wrong.
            </Text>
            <View style={styles.rowBtns}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={openEditor} activeOpacity={0.8}>
                <MaterialIcons name="edit" size={18} color="#fff" />
                <Text style={styles.secondaryBtnText}>Check transcript</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtn} onPress={transcriptLooksGood} activeOpacity={0.8}>
                <MaterialIcons name="check" size={18} color="#4CD964" />
                <Text style={styles.secondaryBtnText}>Looks good</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Bottom bar */}
        <View style={styles.bottomBar}>
          {isReady && !showCheck && !!v.transcription && (
            <TouchableOpacity style={styles.secondaryBtn} onPress={openEditor} activeOpacity={0.8}>
              <MaterialIcons name="edit" size={18} color="#fff" />
              <Text style={styles.secondaryBtnText}>Transcript</Text>
            </TouchableOpacity>
          )}
          {isReady && (
            <TouchableOpacity style={styles.secondaryBtn} onPress={goAIReview} activeOpacity={0.8}>
              <MaterialIcons name="auto-awesome" size={18} color="#FFC93A" />
              <Text style={[styles.secondaryBtnText, { color: '#FFC93A' }]}>AI Review</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.primaryBtn} onPress={goHome} activeOpacity={0.88}>
            <LinearGradient
              colors={['#FFC93A', '#FF9F43']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={styles.primaryBtnGradient}>
              <Text style={styles.primaryBtnText}>Continue Exploring →</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>

      </SafeAreaView>

      {/* Edit transcript modal */}
      <Modal visible={isModalVisible} animationType="slide" transparent>
        <TouchableWithoutFeedback onPress={() => setModalVisible(false)}>
          <View style={styles.modalOverlay}>
            <TouchableWithoutFeedback>
              <View style={styles.modalCard}>
                <View style={styles.modalHandle} />
                <Text style={styles.modalTitle}>Edit Transcript</Text>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  style={styles.modalInput}
                  multiline
                  placeholder="Enter transcription…"
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  textAlignVertical="top"
                />
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancel} onPress={() => setModalVisible(false)} activeOpacity={0.8}>
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modalSave} onPress={handleSave} disabled={saving} activeOpacity={0.88}>
                    <LinearGradient
                      colors={['#FFC93A', '#FF9F43']}
                      start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                      style={styles.modalSaveGradient}>
                      {saving ? <ActivityIndicator color={INK} /> : <Text style={styles.modalSaveText}>Save</Text>}
                    </LinearGradient>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  flex:         { flex: 1 },
  loadingWrap:  { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0B2138' },
  topChrome: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 12 : 0,
    paddingBottom: 12,
  },
  glassBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
  wezumeBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(30,155,215,0.85)',
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20,
  },
  wezumeBadgeText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  videoWrap: {
    flex: 1, marginHorizontal: 16, borderRadius: 18,
    overflow: 'hidden', backgroundColor: '#000',
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  noVideoWrap:  { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  noVideoText:  { color: 'rgba(255,255,255,0.45)', fontSize: 16 },
  processingCard: {
    marginHorizontal: 16, marginTop: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
  },
  cardText: { color: '#fff', fontSize: 13, lineHeight: 18 },
  rowBtns: { flexDirection: 'row', marginTop: 12, gap: 10 },
  hint: { color: 'rgba(255,255,255,0.55)', fontSize: 12, marginTop: 8 },
  processingTitle: { color: '#fff', fontSize: 13, fontWeight: '700', marginBottom: 10, opacity: 0.7, textTransform: 'uppercase', letterSpacing: 0.5 },
  bottomBar: {
    flexDirection: 'row', gap: 10,
    paddingHorizontal: 16, paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
  },
  secondaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    height: 48, paddingHorizontal: 16, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
  },
  secondaryBtnText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  primaryBtn:         { flex: 1 },
  primaryBtnGradient: {
    height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#FFC93A', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35, shadowRadius: 10, elevation: 5,
  },
  primaryBtnText: { color: INK, fontSize: 15, fontWeight: '800' },
  // Modal
  modalOverlay:  { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.65)' },
  modalCard: {
    backgroundColor: '#0F2438',
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 24, paddingTop: 12,
    borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
  },
  modalHandle:    { width: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', alignSelf: 'center', marginBottom: 16 },
  modalTitle:     { color: '#fff', fontSize: 18, fontWeight: '700', marginBottom: 16 },
  modalInput: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
    padding: 14, color: '#fff', fontSize: 15, minHeight: 140, marginBottom: 16,
  },
  modalActions:     { flexDirection: 'row', gap: 10 },
  modalCancel: {
    height: 48, paddingHorizontal: 20, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)',
  },
  modalCancelText:    { color: '#fff', fontSize: 15, fontWeight: '600' },
  modalSave:          { flex: 1 },
  modalSaveGradient:  { height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  modalSaveText:      { color: INK, fontSize: 15, fontWeight: '800' },
});

export default TranscribeScreen;
