import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import * as mediaRepo from '../db/repositories/mediaRepo';
import * as settingsRepo from '../db/repositories/settingsRepo';
import type { ScanScope } from '../db/types';
import { Button, Section, styles } from '../components/ui';
import { useDatabaseControls, useDb } from '../state/DatabaseProvider';

function describe(scope: ScanScope | null) {
  if (!scope) return 'Not chosen yet';
  if (scope.mode === 'all') return 'Everything';
  if (scope.mode === 'buckets') return `${scope.bucketIds.length} album(s)`;
  return 'Selected photos';
}

export default function SettingsScreen() {
  const db = useDb();
  const { reset } = useDatabaseControls();
  const router = useRouter();
  const [scope, setScope] = useState<ScanScope | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      settingsRepo.get<ScanScope>(db, 'scanScope').then(setScope);
    }, [db])
  );

  const clear = () =>
    Alert.alert('Clear index?', "This empties Chort's index. The photos and videos on your phone are not deleted.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          await mediaRepo.clearIndex(db);
          setMessage('Index cleared.');
        },
      },
    ]);

  const resetAll = () =>
    Alert.alert(
      'Reset Chort index?',
      "This deletes Chort's encrypted index and its key, then starts fresh. The photos and videos on your phone are not deleted.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reset', style: 'destructive', onPress: () => reset() },
      ]
    );

  return (
    <View style={styles.screen}>
      <Section>
        <Text style={styles.muted}>What Chort indexes</Text>
        <Text style={styles.body}>{describe(scope)}</Text>
        <Button title="Choose albums" kind="secondary" onPress={() => router.push('/scope')} />
      </Section>
      <Section>
        <Button title="Clear index" kind="secondary" onPress={clear} />
        <Button title="Reset Chort index" kind="danger" onPress={resetAll} />
        {message && <Text style={styles.muted}>{message}</Text>}
      </Section>
      <Button title="Open-source licenses" kind="secondary" onPress={() => router.push('/licenses')} />
      {__DEV__ && <Button title="Diagnostics" kind="secondary" onPress={() => router.push('/diagnostics')} />}
    </View>
  );
}
