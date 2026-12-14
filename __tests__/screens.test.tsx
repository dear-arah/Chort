import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import pkg from '../package.json';

const mockNative = {
  getAccessLevel: jest.fn(),
  getSdkInt: jest.fn(() => 34),
  listBuckets: jest.fn(async () => []),
  queryMediaPage: jest.fn(),
  getMountedVolumes: jest.fn(async () => ['external_primary']),
};
jest.mock('../modules/chort-native', () => mockNative);

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  Link: ({ children }: { children: React.ReactNode }) => children,
  Stack: { Screen: () => null },
}));

const mockDb = { reset: jest.fn(async () => {}) };
jest.mock('../src/state/DatabaseProvider', () => ({
  useDb: () => ({}),
  useDatabaseControls: () => mockDb,
}));

const mockSettings = { get: jest.fn(), set: jest.fn() };
jest.mock('../src/db/repositories/settingsRepo', () => mockSettings);
const mockMedia = {
  count: jest.fn(async () => ({ total: 0, accessible: 0, missing: 0, revoked: 0 })),
  list: jest.fn(async () => []),
  clearIndex: jest.fn(async () => {}),
};
jest.mock('../src/db/repositories/mediaRepo', () => mockMedia);

beforeEach(() => jest.clearAllMocks());

test('denied shows onboarding with an allow button', async () => {
  mockNative.getAccessLevel.mockResolvedValue('denied');
  const Home = require('../src/app/index').default;
  await render(<Home />);
  expect(await screen.findByText('Allow access')).toBeTruthy();
  expect(screen.getByText(/never uploads/i)).toBeTruthy();
});

test('blocked permission offers to open system settings', async () => {
  mockNative.getAccessLevel.mockResolvedValue('denied');
  const perms = require('../src/media/permissions');
  jest.spyOn(perms, 'requestMediaAccess').mockResolvedValue({ level: 'denied', blocked: true });
  const { Linking } = require('react-native');
  const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  const Home = require('../src/app/index').default;
  await render(<Home />);
  fireEvent.press(await screen.findByText('Allow access'));
  fireEvent.press(await screen.findByText('Open settings'));
  expect(open).toHaveBeenCalled();
  expect(screen.getByText(/won.t show the permission prompt again/i)).toBeTruthy();
});

test('full access without a saved scope goes to album choice', async () => {
  mockNative.getAccessLevel.mockResolvedValue('full');
  mockSettings.get.mockResolvedValue(null);
  const Home = require('../src/app/index').default;
  await render(<Home />);
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/scope'));
});

test('library shows counts and item metadata', async () => {
  mockNative.getAccessLevel.mockResolvedValue('partial');
  mockMedia.count.mockResolvedValue({ total: 1, accessible: 0, missing: 0, revoked: 1 });
  mockMedia.list.mockResolvedValue([
    {
      id: 1, mediaStoreId: 1, volume: 'external_primary', uri: 'content://x', mediaType: 'video', mimeType: 'video/mp4',
      displayName: 'clip.mp4', sizeBytes: 2048, width: 1920, height: 1080, durationMs: 3500, dateTakenMs: 0,
      dateModifiedMs: 0, bucketId: 'b', bucketName: 'Camera', accessStatus: 'revoked', firstIndexedAt: 0, lastSeenAt: 0, lastScanJobId: 1,
    },
  ] as never);
  const Home = require('../src/app/index').default;
  await render(<Home />);
  expect(await screen.findByText('clip.mp4')).toBeTruthy();
  expect(screen.getByText(/1920×1080/)).toBeTruthy();
  expect(screen.getByText(/0:03/)).toBeTruthy();
  expect(screen.getByText('revoked')).toBeTruthy();
  expect(screen.getByText('Change selection')).toBeTruthy();
});

test('clear index asks for confirmation and states originals are kept', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockSettings.get.mockResolvedValue({ mode: 'all' });
  const Settings = require('../src/app/settings').default;
  await render(<Settings />);
  fireEvent.press(await screen.findByText('Clear index'));
  expect(alert).toHaveBeenCalled();
  expect(alert.mock.calls[0][1]).toContain('photos and videos on your phone are not deleted');
  expect(mockMedia.clearIndex).not.toHaveBeenCalled();
  const confirm = (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((b) => b.text === 'Clear');
  await confirm!.onPress!();
  expect(mockMedia.clearIndex).toHaveBeenCalled();
});

test('recovery shows reset for WRONG_KEY', async () => {
  const { RecoveryView } = require('../src/components/RecoveryView');
  await render(<RecoveryView code="WRONG_KEY" onReset={jest.fn()} />);
  expect(screen.getByText(/could not be unlocked/i)).toBeTruthy();
  expect(screen.getByText('Reset Chort index')).toBeTruthy();
});

test('recovery offers a non-destructive Try again', async () => {
  const { RecoveryView } = require('../src/components/RecoveryView');
  const onRetry = jest.fn();
  await render(<RecoveryView code="KEYSTORE_UNAVAILABLE" onReset={jest.fn()} onRetry={onRetry} />);
  fireEvent.press(screen.getByText('Try again'));
  expect(onRetry).toHaveBeenCalled();
});

test('library loads the next page only once while a load is in flight', async () => {
  mockNative.getAccessLevel.mockResolvedValue('partial');
  mockMedia.count.mockResolvedValue({ total: 120, accessible: 120, missing: 0, revoked: 0 });
  const item = (id: number) => ({
    id, mediaStoreId: id, volume: 'external_primary', uri: `content://${id}`, mediaType: 'image', mimeType: 'image/png',
    displayName: `img${id}.png`, sizeBytes: 1, width: 1, height: 1, durationMs: null, dateTakenMs: 0, dateModifiedMs: 0,
    bucketId: 'b', bucketName: 'B', accessStatus: 'accessible', firstIndexedAt: 0, lastSeenAt: 0, lastScanJobId: 1,
  });
  let resolveMore!: (v: unknown) => void;
  mockMedia.list
    .mockResolvedValueOnce(Array.from({ length: 50 }, (_, i) => item(i + 1)) as never)
    .mockImplementationOnce(() => new Promise((r) => (resolveMore = r)) as never);
  const Home = require('../src/app/index').default;
  await render(<Home />);
  await screen.findByText('img1.png');
  const list = screen.getByTestId('library-list');
  fireEvent(list, 'endReached');
  fireEvent(list, 'endReached');
  fireEvent(list, 'endReached');
  expect(mockMedia.list).toHaveBeenCalledTimes(2);
  expect(mockMedia.list).toHaveBeenLastCalledWith(expect.anything(), { limit: 50, offset: 50 });
  resolveMore(Array.from({ length: 50 }, (_, i) => item(i + 51)));
  mockMedia.list.mockResolvedValueOnce([] as never);
  await waitFor(() => {
    fireEvent(list, 'endReached');
    expect(mockMedia.list).toHaveBeenCalledTimes(3);
  });
  // The page was appended exactly once, so the next request starts at 100.
  expect(mockMedia.list).toHaveBeenLastCalledWith(expect.anything(), { limit: 50, offset: 100 });
});

test('licenses list SQLCipher and every runtime dependency', async () => {
  const { notices } = require('../src/licenses/notices');
  const names = notices.map((n: { name: string }) => n.name);
  expect(names).toContain('SQLCipher Community Edition');
  for (const dep of Object.keys(pkg.dependencies)) expect(names).toContain(dep);
  const sqlcipher = notices.find((n: { name: string }) => n.name === 'SQLCipher Community Edition');
  expect(sqlcipher.text).toContain('Copyright (c) 2008-2024, ZETETIC LLC');
});
