import { render, screen } from '@testing-library/react-native';
import Index from '../src/app/index';

test('home screen shows the app name', async () => {
  await render(<Index />);
  expect(screen.getByText('Chort')).toBeTruthy();
});
