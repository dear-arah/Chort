const { applySecurityToManifest } = require('../plugins/withChortSecurity');

function baseManifest() {
  return {
    manifest: {
      $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
      'uses-permission': [
        { $: { 'android:name': 'android.permission.INTERNET' } },
        { $: { 'android:name': 'android.permission.WRITE_EXTERNAL_STORAGE' } },
        { $: { 'android:name': 'android.permission.SYSTEM_ALERT_WINDOW' } },
        { $: { 'android:name': 'android.permission.VIBRATE' } },
      ],
      application: [{ $: { 'android:name': '.MainApplication', 'android:allowBackup': 'true' } }],
    },
  };
}

const perms = (m) => m.manifest['uses-permission'].map((p) => p.$['android:name']);

test('disables backup and points at data extraction rules', () => {
  const app = applySecurityToManifest(baseManifest()).manifest.application[0].$;
  expect(app['android:allowBackup']).toBe('false');
  expect(app['android:fullBackupContent']).toBe('false');
  expect(app['android:dataExtractionRules']).toBe('@xml/data_extraction_rules');
});

test('declares exactly the scoped media permissions', () => {
  const p = perms(applySecurityToManifest(baseManifest()));
  for (const name of [
    'android.permission.READ_MEDIA_IMAGES',
    'android.permission.READ_MEDIA_VIDEO',
    'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
    'android.permission.READ_EXTERNAL_STORAGE',
  ]) {
    expect(p.filter((x) => x === name)).toHaveLength(1);
  }
});

test('limits READ_EXTERNAL_STORAGE to Android 12 and lower', () => {
  const m = applySecurityToManifest(baseManifest());
  const res = m.manifest['uses-permission'].find(
    (p) => p.$['android:name'] === 'android.permission.READ_EXTERNAL_STORAGE'
  );
  expect(res.$['android:maxSdkVersion']).toBe('32');
});

test('removes write-storage, overlay and vibrate permissions', () => {
  const p = perms(applySecurityToManifest(baseManifest()));
  expect(p).not.toContain('android.permission.VIBRATE');
  expect(p).not.toContain('android.permission.SYSTEM_ALERT_WINDOW');
});

test('is idempotent', () => {
  const once = applySecurityToManifest(baseManifest());
  const twice = applySecurityToManifest(once);
  expect(perms(twice)).toEqual(perms(once));
});

test('release overlay manifest removes INTERNET', () => {
  const { releaseManifestXml } = require('../plugins/withChortSecurity');
  expect(releaseManifestXml).toContain('android.permission.INTERNET');
  expect(releaseManifestXml).toContain('tools:node="remove"');
});

test('strips WRITE_EXTERNAL_STORAGE merged in from libraries', () => {
  const m = applySecurityToManifest(baseManifest());
  expect(m.manifest.$['xmlns:tools']).toBe('http://schemas.android.com/tools');
  const removal = m.manifest['uses-permission'].filter(
    (p) => p.$['android:name'] === 'android.permission.WRITE_EXTERNAL_STORAGE'
  );
  expect(removal).toEqual([{ $: { 'android:name': 'android.permission.WRITE_EXTERNAL_STORAGE', 'tools:node': 'remove' } }]);
});
