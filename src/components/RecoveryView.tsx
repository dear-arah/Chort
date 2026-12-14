import { Alert, Text, View } from 'react-native';
import { Button, styles } from './ui';

const EXPLANATIONS: Record<string, string> = {
  WRONG_KEY: "Chort's encrypted index could not be unlocked with this phone's key.",
  KEY_BLOB_MISSING: "Chort's index exists but its protected key is missing, so it could not be unlocked.",
  KEY_INVALIDATED: "The phone's secure key store no longer holds Chort's key, so the index could not be unlocked.",
  UNWRAP_FAILED: "Chort's protected key appears damaged, so the index could not be unlocked.",
  KEYSTORE_UNAVAILABLE: "The phone's secure key store could not be used, so the index could not be unlocked.",
  MIGRATION_FAILED: "Chort's index could not be upgraded to this version.",
  OPEN_FAILED: "Chort's index could not be opened.",
  RESET_FAILED: "Chort's index could not be deleted, so its key was kept. Close Chort and try again.",
};

export function RecoveryView({ code, onReset, onRetry }: { code: string; onReset: () => void; onRetry?: () => void }) {
  const confirm = () =>
    Alert.alert(
      'Reset Chort index?',
      "This deletes Chort's encrypted index and its key, then starts fresh. The photos and videos on your phone are not deleted.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reset', style: 'destructive', onPress: onReset },
      ]
    );
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Chort needs attention</Text>
      <Text style={styles.body}>{EXPLANATIONS[code] ?? EXPLANATIONS.OPEN_FAILED}</Text>
      <Text style={styles.muted}>Code: {code}</Text>
      {onRetry && <Button title="Try again" onPress={onRetry} />}
      <Button title="Reset Chort index" kind="danger" onPress={confirm} />
    </View>
  );
}
