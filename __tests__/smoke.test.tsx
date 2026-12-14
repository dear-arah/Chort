import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

jest.mock('expo-router', () => {
  const { Text: T } = require('react-native');
  const Stack = ({ children }: { children: ReactNode }) => children;
  Stack.Screen = ({ options }: { options: { title: string } }) => <T>{options.title}</T>;
  return { Stack };
});
jest.mock('../src/state/DatabaseProvider', () => ({
  DatabaseProvider: ({ children }: { children: ReactNode }) => children,
}));

test('app root layout loads and titles the home screen Chort', async () => {
  const RootLayout = require('../src/app/_layout').default;
  await render(<RootLayout />);
  expect(screen.getByText('Chort')).toBeTruthy();
  expect(screen.getByText('Open-source licenses')).toBeTruthy();
  expect(Text).toBeDefined();
});
