import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function Button({ title, onPress, kind = 'primary', disabled }: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[kind], (pressed || disabled) && styles.dim]}>
      <Text style={[styles.buttonText, kind === 'secondary' && styles.secondaryText]}>{title}</Text>
    </Pressable>
  );
}

/** Screen container that keeps content clear of the system navigation bar (3-button nav included). */
export function Screen({ style, ...props }: ViewProps) {
  const insets = useSafeAreaInsets();
  return <View {...props} style={[styles.screen, { paddingBottom: 16 + insets.bottom }, style]} />;
}

export function Section({ children }: { children: ReactNode }) {
  return <View style={styles.section}>{children}</View>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, backgroundColor: '#fff' },
  section: { gap: 8 },
  title: { fontSize: 20, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 21, color: '#222' },
  muted: { fontSize: 13, color: '#666' },
  button: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 8, alignItems: 'center' },
  primary: { backgroundColor: '#1f5fbf' },
  secondary: { backgroundColor: '#eef2f8' },
  danger: { backgroundColor: '#b3261e' },
  dim: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  secondaryText: { color: '#1f5fbf' },
  row: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#ddd', gap: 2 },
  badge: { alignSelf: 'flex-start', fontSize: 12, paddingHorizontal: 6, borderRadius: 4, overflow: 'hidden' },
});
