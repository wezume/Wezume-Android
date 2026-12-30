import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator,
  RefreshControl, Dimensions, Platform, StatusBar,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { PieChart } from 'react-native-chart-kit';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import apiClient from './api';

// Admin analytics (pitch@wezume.com). One call: /api/admin/analytics.

// Fixed categorical order (validated palette); "Others" is always gray and last.
const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const OTHERS_COLOR = '#A7B1BE';
const MAX_SLICES = 8;

const INK = '#0B1623';
const INK2 = '#4A5A70';
const CHART_SIZE = Math.min(200, Dimensions.get('window').width - 64);

const TOTALS = [
  ['users', 'Users'],
  ['videos', 'Videos'],
  ['recruiters', 'Recruiters & investors'],
  ['placementCells', 'Placement cells'],
  ['privateVideos', 'Private videos'],
  ['signupsThisWeek', 'Signups this week'],
];

const CHARTS = [
  ['userType', 'Users by type'],
  ['role', 'Function (from what they said in their video)'],
  ['degree', 'Degree'],
  ['industry', 'Industry'],
  ['videoStatus', 'Video status'],
];

// Keeps the largest slices, folds the rest (and any "Others") into one gray slice at the end.
const toSlices = (rows = []) => {
  const others = rows.filter(r => r.label === 'Others').reduce((s, r) => s + r.count, 0);
  const named = rows.filter(r => r.label !== 'Others' && r.count > 0);
  const kept = named.slice(0, others > 0 || named.length > MAX_SLICES ? MAX_SLICES - 1 : MAX_SLICES);
  const rest = named.slice(kept.length).reduce((s, r) => s + r.count, 0) + others;
  const slices = kept.map((r, i) => ({ label: r.label, count: r.count, color: SERIES[i] }));
  if (rest > 0) slices.push({ label: 'Others', count: rest, color: OTHERS_COLOR });
  return slices;
};

const PieCard = ({ title, rows }) => {
  const slices = toSlices(rows);
  const total = slices.reduce((s, r) => s + r.count, 0);
  if (total === 0) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      <View style={styles.pieWrap}>
        <PieChart
          data={slices.map(s => ({ name: s.label, population: s.count, color: s.color }))}
          width={CHART_SIZE}
          height={CHART_SIZE}
          accessor="population"
          backgroundColor="transparent"
          paddingLeft={String(CHART_SIZE / 4)}
          hasLegend={false}
          chartConfig={{ color: () => INK }}
        />
      </View>
      {slices.map(s => (
        <View key={s.label} style={styles.legendRow}>
          <View style={[styles.swatch, { backgroundColor: s.color }]} />
          <Text style={styles.legendLabel} numberOfLines={1}>{s.label}</Text>
          <Text style={styles.legendValue}>{s.count}</Text>
          <Text style={styles.legendPct}>{Math.round((s.count / total) * 100)}%</Text>
        </View>
      ))}
    </View>
  );
};

const AnalyticScreen = () => {
  const navigation = useNavigation();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get('/api/admin/analytics');
      setData(res.data);
      setError(null);
    } catch (e) {
      setError(e?.response?.status === 403 ? 'Analytics is for the admin account only.' : 'Could not load analytics.');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color={INK} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Analytics</Text>
      </View>

      {!data && !error ? (
        <ActivityIndicator size="large" color="#1E9BD7" style={{ marginTop: 60 }} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
          {error && <Text style={styles.error}>{error}</Text>}

          {data && (
            <>
              <View style={styles.tiles}>
                {TOTALS.map(([key, label]) => (
                  <View key={key} style={styles.tile}>
                    <Text style={styles.tileValue}>{data.totals?.[key] ?? 0}</Text>
                    <Text style={styles.tileLabel}>{label}</Text>
                  </View>
                ))}
              </View>

              {CHARTS.map(([key, title]) => (
                <PieCard key={key} title={title} rows={data.charts?.[key]} />
              ))}

              {data.topActive?.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Most active this week</Text>
                  {data.topActive.map((u, i) => (
                    <View key={i} style={styles.legendRow}>
                      <Text style={styles.legendLabel} numberOfLines={1}>{(u.name || '').trim()}</Text>
                      <Text style={styles.legendPct}>{u.jobOption}</Text>
                      <Text style={styles.legendValue}>{u.activeTime}</Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1, backgroundColor: '#F4F8FC',
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 50,
  },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  backBtn: { padding: 6, marginRight: 6 },
  headerTitle: { fontSize: 20, fontWeight: '800', color: INK },
  scroll: { padding: 16, paddingBottom: 40 },
  error: { color: '#C0392B', textAlign: 'center', marginVertical: 20 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  tile: {
    width: '48%', backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 12,
    borderWidth: 1, borderColor: '#E5ECF3',
  },
  tileValue: { fontSize: 24, fontWeight: '800', color: INK },
  tileLabel: { fontSize: 12, color: INK2, marginTop: 2 },
  card: {
    backgroundColor: '#fff', borderRadius: 16, padding: 16, marginTop: 4, marginBottom: 12,
    borderWidth: 1, borderColor: '#E5ECF3',
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: INK, marginBottom: 6 },
  pieWrap: { alignItems: 'center', marginVertical: 4 },
  legendRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5 },
  swatch: { width: 12, height: 12, borderRadius: 3, marginRight: 8 },
  legendLabel: { flex: 1, fontSize: 13, color: INK },
  legendValue: { fontSize: 13, fontWeight: '700', color: INK, marginLeft: 8, minWidth: 36, textAlign: 'right' },
  legendPct: { fontSize: 12, color: INK2, marginLeft: 8, minWidth: 36, textAlign: 'right' },
});

export default AnalyticScreen;
