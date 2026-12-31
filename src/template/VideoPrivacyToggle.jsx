import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, Switch, StyleSheet, Alert } from 'react-native';
import apiClient from './api';
import { markDiscoverStale } from './discoverCache';

// Dashboard Public/Private switch. Default is public.
// Private = hidden from Discover and search for other jobseekers; recruiters, investors, the
// user's own placement cell and anyone with the share link can still watch it.
const VideoPrivacyToggle = ({ value }) => {
  const [isPrivate, setIsPrivate] = useState(!!value);
  const [saving, setSaving] = useState(false);

  useEffect(() => { setIsPrivate(!!value); }, [value]);

  const onToggle = useCallback(async (next) => {
    setIsPrivate(next);
    setSaving(true);
    try {
      const res = await apiClient.put('/api/users/me/video-privacy', { private: next });
      setIsPrivate(!!res.data?.videoPrivate);
      markDiscoverStale();
    } catch (_) {
      setIsPrivate(!next);
      Alert.alert('Could not change', 'Please check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }, []);

  return (
    <View style={styles.row}>
      <View style={styles.textWrap}>
        <Text style={styles.title}>{isPrivate ? 'Private video' : 'Public video'}</Text>
        <Text style={styles.sub}>
          {isPrivate
            ? 'Hidden from Discover. Recruiters, investors, your placement cell and anyone with your share link can still see it.'
            : 'Anyone on Wezume can find your video in Discover.'}
        </Text>
      </View>
      <Switch
        value={isPrivate}
        onValueChange={onToggle}
        disabled={saving}
        trackColor={{ true: '#0E5A8E', false: '#C9D6E2' }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', marginTop: 12, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: '#E5ECF3',
  },
  textWrap: { flex: 1, paddingRight: 10 },
  title: { fontSize: 14, fontWeight: '700', color: '#0B1623' },
  sub: { fontSize: 12, color: '#4A5A70', marginTop: 2, lineHeight: 16 },
});

export default VideoPrivacyToggle;
