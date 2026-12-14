import { ScrollView, Text, View } from 'react-native';
import { styles } from '../components/ui';
import { notices } from '../licenses/notices';

export default function LicensesScreen() {
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      {notices.map((n) => (
        <View key={n.name} style={styles.row}>
          <Text style={styles.body}>
            {n.name} — {n.license}
          </Text>
          {n.text && <Text style={styles.muted}>{n.text}</Text>}
        </View>
      ))}
    </ScrollView>
  );
}
