import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import * as native from '../../modules/chort-native';
import { Button, Screen, styles } from '../components/ui';
import { runScan, ScanError, type ScanResult } from '../media/scan';
import { useDb } from '../state/DatabaseProvider';

export default function ScanScreen() {
  const db = useDb();
  const router = useRouter();
  const controller = useRef<AbortController | null>(null);
  const [running, setRunning] = useState(false);
  const [seen, setSeen] = useState(0);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Leaving the screen cancels the scan (a cancelled scan marks nothing missing).
  useEffect(() => () => controller.current?.abort(), []);

  const start = async () => {
    controller.current = new AbortController();
    setRunning(true);
    setSeen(0);
    setResult(null);
    setError(null);
    try {
      setResult(await runScan(db, native, { signal: controller.current.signal, onProgress: setSeen }));
    } catch (e) {
      if (e instanceof ScanError && e.code === 'SCOPE_REQUIRED') router.push('/scope');
      else if (e instanceof ScanError && e.code === 'DENIED') setError('Chort has no access to photos and videos.');
      else if (e instanceof ScanError && e.code === 'ALREADY_RUNNING') setError('A scan is already running.');
      else setError('The scan stopped because of an error. Nothing was changed on your phone.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Screen>
      <Text style={styles.body}>Reads metadata only. Photos and videos are never opened, changed or copied.</Text>
      {running ? (
        <>
          <Text style={styles.title}>{seen} items read…</Text>
          <Button title="Cancel" kind="secondary" onPress={() => controller.current?.abort()} />
        </>
      ) : (
        <Button title="Start scan" onPress={start} />
      )}
      {result && (
        <Text style={styles.body}>
          {result.status === 'cancelled' ? 'Cancelled. ' : 'Done. '}
          {result.seen} read · {result.added} new · {result.updated} updated · {result.missing} no longer available
        </Text>
      )}
      {error && <Text style={styles.body}>{error}</Text>}
    </Screen>
  );
}
