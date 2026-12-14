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

export interface AccessRequestResult {
  level: AccessLevel;
  /** Android will not show the prompt again; the user must allow access in system settings. */
  blocked: boolean;
}

/** Shows the system permission dialog; on Android 14+ the user can pick "Select photos". */
export async function requestMediaAccess(): Promise<AccessRequestResult> {
  const results = await PermissionsAndroid.requestMultiple(mediaPermissionsFor(native.getSdkInt()));
  const level = await native.getAccessLevel();
  const neverAsk = Object.values(results).some((r) => r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN);
  return { level, blocked: level === 'denied' && neverAsk };
}
