import { PermissionsAndroid } from 'react-native';
import { mediaPermissionsFor } from '../permissions';

jest.mock('../../../modules/chort-native', () => ({ getSdkInt: jest.fn(() => 34), getAccessLevel: jest.fn() }));
const mockNative = jest.requireMock('../../../modules/chort-native') as {
  getSdkInt: jest.Mock;
  getAccessLevel: jest.Mock;
};

const P = PermissionsAndroid.PERMISSIONS;

test('Android 14+ asks for media plus "Select photos"', () => {
  expect(mediaPermissionsFor(34)).toEqual([P.READ_MEDIA_IMAGES, P.READ_MEDIA_VIDEO, P.READ_MEDIA_VISUAL_USER_SELECTED]);
});

test('Android 13 asks for full media read', () => {
  expect(mediaPermissionsFor(33)).toEqual([P.READ_MEDIA_IMAGES, P.READ_MEDIA_VIDEO]);
});

test('Android 12 and lower ask for storage read only', () => {
  expect(mediaPermissionsFor(32)).toEqual([P.READ_EXTERNAL_STORAGE]);
  expect(mediaPermissionsFor(24)).toEqual([P.READ_EXTERNAL_STORAGE]);
});

describe('requestMediaAccess', () => {

  test('reports blocked when Android will not show the prompt again', async () => {
    mockNative.getAccessLevel.mockResolvedValue('denied');
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [P.READ_MEDIA_IMAGES]: 'never_ask_again',
      [P.READ_MEDIA_VIDEO]: 'never_ask_again',
      [P.READ_MEDIA_VISUAL_USER_SELECTED]: 'never_ask_again',
    } as never);
    const { requestMediaAccess } = require('../permissions');
    await expect(requestMediaAccess()).resolves.toEqual({ level: 'denied', blocked: true });
  });

  test('not blocked after a plain denial', async () => {
    mockNative.getAccessLevel.mockResolvedValue('denied');
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [P.READ_MEDIA_IMAGES]: 'denied',
    } as never);
    const { requestMediaAccess } = require('../permissions');
    await expect(requestMediaAccess()).resolves.toEqual({ level: 'denied', blocked: false });
  });

  test('partial grant is not blocked', async () => {
    mockNative.getAccessLevel.mockResolvedValue('partial');
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [P.READ_MEDIA_IMAGES]: 'never_ask_again',
      [P.READ_MEDIA_VISUAL_USER_SELECTED]: 'granted',
    } as never);
    const { requestMediaAccess } = require('../permissions');
    await expect(requestMediaAccess()).resolves.toEqual({ level: 'partial', blocked: false });
  });
});
