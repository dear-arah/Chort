import { PermissionsAndroid } from 'react-native';
import { mediaPermissionsFor } from '../permissions';

jest.mock('../../../modules/chort-native', () => ({}));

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
