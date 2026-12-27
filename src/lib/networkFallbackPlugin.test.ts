import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { addInstallCall } = createRequire(import.meta.url)('../../plugins/withNetworkFallback.js');

const APP = `class MainApplication : Application() {
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
  }
}
`;

test('installs the network fallback before React Native loads', () => {
  const out: string = addInstallCall(APP);
  assert.match(out, /super\.onCreate\(\)\n {4}NetworkFallback\.install\(this\)\n {4}loadReactNative/);
});

test('a second prebuild does not add it again', () => {
  const once = addInstallCall(APP);
  assert.equal(addInstallCall(once), once);
});

test('a template without the anchor fails the build instead of dropping the fix', () => {
  assert.throws(() => addInstallCall('class MainApplication'), /not found/);
});
