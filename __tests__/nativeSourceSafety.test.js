// Guards the "never modify original media" rule: Chort's production Kotlin
// must contain no MediaStore write/delete calls, no output streams and no logcat.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'modules', 'chort-native', 'android', 'src', 'main');
const FORBIDDEN = /\.(delete|update|insert|bulkInsert|applyBatch)\s*\(|openOutputStream|openFileDescriptor\([^)]*"[^"]*w|createWriteRequest|createDeleteRequest|createTrashRequest|android\.util\.Log\b/;

function kotlinFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? kotlinFiles(p) : p.endsWith('.kt') ? [p] : [];
  });
}

test('native module source exists', () => {
  expect(kotlinFiles(root).length).toBeGreaterThan(0);
});

test('no media write, delete or logging calls in production Kotlin', () => {
  const offenders = kotlinFiles(root).flatMap((f) =>
    fs
      .readFileSync(f, 'utf8')
      .split('\n')
      .map((line, i) => ({ f: path.basename(f), line: i + 1, text: line }))
      .filter((l) => FORBIDDEN.test(l.text) && !l.text.includes('blobFile.delete') && !l.text.includes('tmp.delete'))
  );
  expect(offenders).toEqual([]);
});

test('the pattern catches a write call', () => {
  expect(FORBIDDEN.test('resolver.delete(uri, null, null)')).toBe(true);
  expect(FORBIDDEN.test('import android.util.Log')).toBe(true);
});
