import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 48, left: 0, right: 0 }),
}));

test('Screen keeps content above the system navigation bar', async () => {
  const { Screen } = require('../src/components/ui');
  await render(
    <Screen testID="screen">
      <Text>content</Text>
    </Screen>
  );
  const style = StyleSheet.flatten(screen.getByTestId('screen').props.style);
  expect(style.paddingBottom).toBeGreaterThanOrEqual(48);
});
