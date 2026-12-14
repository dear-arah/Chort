import { Stack } from 'expo-router';
import { DatabaseProvider } from '../state/DatabaseProvider';

export default function RootLayout() {
  return (
    <DatabaseProvider>
      <Stack>
        <Stack.Screen name="index" options={{ title: 'Chort' }} />
        <Stack.Screen name="scope" options={{ title: 'Choose albums' }} />
        <Stack.Screen name="scan" options={{ title: 'Scan' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="licenses" options={{ title: 'Open-source licenses' }} />
        <Stack.Screen name="diagnostics" options={{ title: 'Diagnostics' }} />
      </Stack>
    </DatabaseProvider>
  );
}
