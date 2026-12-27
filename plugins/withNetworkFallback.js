/**
 * Expo config plugin: installs NetworkFallback.kt (see there) in the generated Android project.
 * android/ is not in the repo, so a change made there by hand would be missing from the release.
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withMainApplication } = require('expo/config-plugins');

const CALL = 'NetworkFallback.install(this)';
const ANCHOR = /^([ \t]*)super\.onCreate\(\)[ \t]*$/m;

/** Adds the call as the first step of MainApplication.onCreate; throws when it cannot. */
function addInstallCall(source) {
  if (source.includes(CALL)) return source;
  if (!ANCHOR.test(source)) {
    throw new Error('withNetworkFallback: super.onCreate() not found in MainApplication');
  }
  return source.replace(ANCHOR, (line, indent) => `${line}\n${indent}${CALL}`);
}

function withNetworkFallback(config) {
  config = withMainApplication(config, (c) => {
    c.modResults.contents = addInstallCall(c.modResults.contents);
    return c;
  });
  return withDangerousMod(config, ['android', (c) => {
    const pkg = c.android.package;
    const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/java', ...pkg.split('.'));
    const source = fs.readFileSync(path.join(__dirname, 'NetworkFallback.kt'), 'utf8');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'NetworkFallback.kt'), source.replace(/^package .*$/m, `package ${pkg}`));
    return c;
  }]);
}

module.exports = withNetworkFallback;
module.exports.addInstallCall = addInstallCall;
