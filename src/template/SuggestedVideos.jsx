import React, { useEffect, useState, memo } from 'react';
import { View, Text, TouchableOpacity, ImageBackground, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import apiClient from './api';
import { formatVideos } from './discoverCache';

// "Watch top pitches like yours": 3 random picks among the best-scored videos of people in the
// same field (from what they said), then the same degree, then anyone. One small call per visit.
const SuggestedVideos = () => {
  const navigation = useNavigation();
  const [videos, setVideos] = useState([]);
  const [reasons, setReasons] = useState({});

  useEffect(() => {
    let alive = true;
    apiClient.get('/api/videos/suggested')
      .then(res => {
        if (!alive) return;
        const list = Array.isArray(res.data) ? res.data : [];
        setReasons(Object.fromEntries(list.map(v => [v.id, v.reason])));
        setVideos(formatVideos(list));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  if (videos.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Watch top pitches like yours</Text>
      <View style={styles.row}>
        {videos.map((v, index) => (
          <TouchableOpacity
            key={v.id}
            style={styles.card}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('FilterSwipe', { index, allvideos: videos })}>
            <ImageBackground source={{ uri: v.thumbnail }} style={styles.thumb} imageStyle={styles.thumbImg}>
              <LinearGradient colors={['transparent', 'rgba(0,0,0,0.75)']} style={styles.shade}>
                <Text style={styles.name} numberOfLines={1}>{v.firstName}</Text>
                <Text style={styles.reason} numberOfLines={1}>{reasons[v.id]}</Text>
              </LinearGradient>
            </ImageBackground>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginTop: 18 },
  title: { fontSize: 16, fontWeight: '700', color: '#0B1623', marginBottom: 10 },
  row: { flexDirection: 'row', gap: 10 },
  card: { flex: 1, aspectRatio: 9 / 16, borderRadius: 14, overflow: 'hidden', backgroundColor: '#0B2138' },
  thumb: { flex: 1, justifyContent: 'flex-end' },
  thumbImg: { borderRadius: 14 },
  shade: { paddingHorizontal: 8, paddingTop: 24, paddingBottom: 8 },
  name: { color: '#fff', fontSize: 12, fontWeight: '700' },
  reason: { color: '#FFC93A', fontSize: 10, marginTop: 1 },
});

export default memo(SuggestedVideos);
