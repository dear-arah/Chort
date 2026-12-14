import { PermissionsAndroid, type Permission } from 'react-native';
import * as native from '../../modules/chort-native';
import type { AccessLevel } from '../db/types';

/** The permissions Chort asks for on this Android version (see SECURITY.md). */
export function mediaPermissionsFor(sdkInt: number): Permission[] {
  const P = PermissionsAndroid.PERMISSIONS;
  if (sdkInt >= 34) return [P.READ_MEDIA_IMAGES, P.READ_MEDIA_VIDEO, P.READ_MEDIA_VISUAL_USER_SELECTED];
  if (sdkInt === 33) return [P.READ_MEDIA_IMAGES, P.READ_MEDIA_VIDEO];
  return [P.READ_EXTERNAL_STORAGE];
}

/** Shows the system permission dialog; on Android 14+ the user can pick "Select photos". */
export async function requestMediaAccess(): Promise<AccessLevel> {
  await PermissionsAndroid.requestMultiple(mediaPermissionsFor(native.getSdkInt()));
  return native.getAccessLevel();
}
