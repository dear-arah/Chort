import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Switch, Text, View } from 'react-native';
import * as native from '../../modules/chort-native';
import * as settingsRepo from '../db/repositories/settingsRepo';
import type { ScanScope } from '../db/types';
import { Button, styles } from '../components/ui';
import { applyScopeChange } from '../media/scan';
import { useDb } from '../state/DatabaseProvider';

/** Shown when Chort has full gallery access: nothing is indexed until the user picks albums or "Everything". */
export default function ScopeScreen() {
  const db = useDb();
  const router = useRouter();
  const [buckets, setBuckets] = useState<native.BucketInfo[]>([]);
  const [everything, setEverything] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    (async () => {
      setBuckets(await native.listBuckets());
      const saved = await settingsRepo.get<ScanScope>(db, 'scanScope');
      if (saved?.mode === 'all') setEverything(true);
      if (saved?.mode === 'buckets') setSelected(new Set(saved.bucketIds));
    })();
  }, [db]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const save = async () => {
    await applyScopeChange(db, everything ? { mode: 'all' } : { mode: 'buckets', bucketIds: [...selected] }, Date.now());
    router.replace('/');
  };

  return (
    <View style={styles.screen}>
      <Text style={styles.body}>
        Chort can see your whole gallery. Choose what it should index. Albums you leave out are removed from Chort's
        index; your photos and videos are never touched.
      </Text>
      <View style={[styles.row, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
        <Text style={styles.body}>Everything</Text>
        <Switch value={everything} onValueChange={setEverything} />
      </View>
      {!everything && (
        <FlatList
          data={buckets}
          keyExtractor={(b) => b.bucketId}
          renderItem={({ item }) => (
            <View style={[styles.row, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
              <Text style={styles.body}>
                {item.name || 'Unnamed album'} <Text style={styles.muted}>({item.count})</Text>
              </Text>
              <Switch value={selected.has(item.bucketId)} onValueChange={() => toggle(item.bucketId)} />
            </View>
          )}
        />
      )}
      <Button title="Save" onPress={save} disabled={!everything && selected.size === 0} />
    </View>
  );
}
