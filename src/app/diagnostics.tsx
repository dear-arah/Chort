import { useState } from 'react';
import { Text, View } from 'react-native';
import * as native from '../../modules/chort-native';
import { Button, styles } from '../components/ui';
import { DATABASE_NAME } from '../db/open';
import { selfTest, type CheckResult } from '../diagnostics/selfTest';
import { useDb } from '../state/DatabaseProvider';

async function opensWithRandomKey(): Promise<boolean> {
  const sqlite = require('expo-sqlite') as typeof import('expo-sqlite');
  const key = Array.from({ length: 32 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('');
  const other = await sqlite.openDatabaseAsync(DATABASE_NAME, { useNewConnection: true });
  try {
    await other.execAsync(`PRAGMA key = "x'${key}'"`);
    await other.getFirstAsync('SELECT count(*) AS n FROM sqlite_master');
    return true;
  } catch {
    return false;
  } finally {
    await other.closeAsync().catch(() => {});
  }
}

/** Development builds only (linked from Settings when __DEV__). */
export default function DiagnosticsScreen() {
  const db = useDb();
  const [results, setResults] = useState<CheckResult[] | null>(null);
  const [backing, setBacking] = useState<string | null>(null);

  if (!__DEV__) return null;

  const run = async () => {
    setResults(
      await selfTest(db, {
        readDbHeaderHex: native.readDbHeaderHex,
        dbFilesContain: native.dbFilesContain,
        opensWithRandomKey,
      })
    );
    setBacking(await native.getKeyBacking());
  };

  return (
    <View style={styles.screen}>
      <Button title="Run encryption self-test" onPress={run} />
      {results?.map((r) => (
        <Text key={r.name} style={styles.body} testID={`selftest-${r.pass ? 'pass' : 'fail'}`}>
          {r.pass ? 'PASS' : 'FAIL'} — {r.name}
        </Text>
      ))}
      {backing && <Text style={styles.muted}>Key storage: {backing}</Text>}
    </View>
  );
}
