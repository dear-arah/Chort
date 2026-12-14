import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { FlatList, Linking, Text, View } from 'react-native';
import * as native from '../../modules/chort-native';
import * as mediaRepo from '../db/repositories/mediaRepo';
import * as settingsRepo from '../db/repositories/settingsRepo';
import type { AccessLevel, MediaItem, ScanScope } from '../db/types';
import { Button, Screen, styles } from '../components/ui';
import { formatBytes, formatDate, formatDimensions, formatDuration } from '../format';
import { requestMediaAccess } from '../media/permissions';
import { resolveScope } from '../media/scope';
import { useDb } from '../state/DatabaseProvider';

const PAGE = 50;

type Counts = Awaited<ReturnType<typeof mediaRepo.count>>;
type State =
  | { kind: 'loading' }
  | { kind: 'denied' }
  | { kind: 'library'; level: AccessLevel; counts: Counts; items: MediaItem[] };

export default function Home() {
  const db = useDb();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [blocked, setBlocked] = useState(false);
  const loadingMore = useRef(false);

  const load = useCallback(async () => {
    const level = await native.getAccessLevel();
    if (level === 'denied') return setState({ kind: 'denied' });
    if (level === 'full' && resolveScope(level, await settingsRepo.get<ScanScope>(db, 'scanScope')) === 'SCOPE_REQUIRED') {
      router.replace('/scope');
      return;
    }
    const [counts, items] = await Promise.all([mediaRepo.count(db), mediaRepo.list(db, { limit: PAGE, offset: 0 })]);
    setState({ kind: 'library', level, counts, items });
  }, [db, router]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const ask = async () => {
    setBlocked((await requestMediaAccess()).blocked);
    await load();
  };

  // FlatList can fire onEndReached several times before state updates; load one page at a time.
  const loadMore = async () => {
    if (loadingMore.current || state.kind !== 'library' || state.items.length >= state.counts.total) return;
    loadingMore.current = true;
    try {
      const more = await mediaRepo.list(db, { limit: PAGE, offset: state.items.length });
      setState((prev) => {
        if (prev.kind !== 'library') return prev;
        const seen = new Set(prev.items.map((i) => i.id));
        return { ...prev, items: [...prev.items, ...more.filter((i) => !seen.has(i.id))] };
      });
    } finally {
      loadingMore.current = false;
    }
  };

  if (state.kind === 'loading') return <Screen />;

  if (state.kind === 'denied') {
    return (
      <Screen>
        <Text style={styles.title}>Welcome to Chort</Text>
        <Text style={styles.body}>
          Chort organizes the photos and videos you allow it to see. In this version it reads only their names, sizes,
          dates, dimensions and lengths. It never changes or deletes them, never uploads anything, and keeps its index
          encrypted on this phone.
        </Text>
        <Text style={styles.muted}>On Android 14 and newer you can choose "Select photos" to share only some items.</Text>
        <Button title="Allow access" onPress={ask} />
        {blocked && (
          <>
            <Text style={styles.body}>
              Android won't show the permission prompt again. Open Chort's settings, then allow Photos and videos.
            </Text>
            <Button title="Open settings" kind="secondary" onPress={() => Linking.openSettings()} />
          </>
        )}
      </Screen>
    );
  }

  const { counts, items, level } = state;
  return (
    <Screen>
      <Text style={styles.body}>
        {counts.total} indexed · {counts.accessible} available · {counts.missing} missing · {counts.revoked} no access
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button title="Scan" onPress={() => router.push('/scan')} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Settings" kind="secondary" onPress={() => router.push('/settings')} />
        </View>
      </View>
      {level === 'partial' && native.getSdkInt() >= 34 && (
        <Button title="Change selection" kind="secondary" onPress={ask} />
      )}
      <FlatList
        testID="library-list"
        data={items}
        keyExtractor={(i) => String(i.id)}
        onEndReached={loadMore}
        ListEmptyComponent={<Text style={styles.muted}>Nothing indexed yet. Tap Scan.</Text>}
        renderItem={({ item }) => <MediaRow item={item} />}
      />
    </Screen>
  );
}

function MediaRow({ item }: { item: MediaItem }) {
  const details = [
    item.mediaType,
    formatBytes(item.sizeBytes),
    formatDimensions(item.width, item.height),
    formatDuration(item.durationMs),
  ].filter(Boolean);
  return (
    <View style={styles.row}>
      <Text style={styles.body}>{item.displayName ?? 'Untitled'}</Text>
      <Text style={styles.muted}>
        {details.join(' · ')} · {formatDate(item.dateTakenMs)}
      </Text>
      <Text style={[styles.badge, { backgroundColor: item.accessStatus === 'accessible' ? '#e3f1e6' : '#fbe9e7' }]}>
        {item.accessStatus}
      </Text>
    </View>
  );
}
