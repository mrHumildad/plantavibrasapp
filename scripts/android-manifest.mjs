// Enforces the manifest rules the experiment got wrong. Runs after
// `cap add android` and every `cap sync android` (see package.json), and is
// idempotent: running it twice changes nothing the second time.
//
// - allowBackup="false" and fullBackupContent="false": voice, heart rate and
//   breathing are health data and must never leave the device via Android
//   backup.
// - Location: ACCESS_COARSE_LOCATION only (~city-block accuracy; the app then
//   rounds to ~10 km). ACCESS_FINE_LOCATION is removed if anything adds it.
//   The location hardware feature is optional so phones without GPS can install.
// - Microphone permissions are NOT added here; they arrive with the voice
//   check-in (P3), together with MODIFY_AUDIO_SETTINGS, which Capacitor's
//   WebChromeClient needs beside RECORD_AUDIO.

import { readFileSync, writeFileSync } from 'node:fs'

const path = new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url)

let xml
try {
  xml = readFileSync(path, 'utf8')
} catch {
  console.error('android-manifest: no Android project yet. Run `npm run android:init` first.')
  process.exit(1)
}

function setAppAttribute(source, name, value) {
  const attr = new RegExp(`android:${name}="[^"]*"`)
  const appTag = /<application\b[^>]*>/
  const tag = source.match(appTag)?.[0]
  if (!tag) throw new Error('android-manifest: <application> tag not found')
  const fixed = attr.test(tag)
    ? tag.replace(attr, `android:${name}="${value}"`)
    : tag.replace('<application', `<application\n        android:${name}="${value}"`)
  return source.replace(tag, fixed)
}

function ensureBeforeApplication(source, line, test) {
  if (test.test(source)) return source
  return source.replace(/(\n?)(\s*)<application\b/, `$1$2${line}\n$2<application`)
}

const before = xml
xml = setAppAttribute(xml, 'allowBackup', 'false')
xml = setAppAttribute(xml, 'fullBackupContent', 'false')
xml = xml.replace(/[ \t]*<uses-permission\s+android:name="android\.permission\.ACCESS_FINE_LOCATION"\s*\/>\r?\n?/g, '')
xml = ensureBeforeApplication(
  xml,
  '<uses-permission android:name="android.permission.INTERNET" />',
  /android\.permission\.INTERNET"/,
)
xml = ensureBeforeApplication(
  xml,
  '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
  /android\.permission\.ACCESS_COARSE_LOCATION"/,
)
xml = ensureBeforeApplication(
  xml,
  '<uses-feature android:name="android.hardware.location" android:required="false" />',
  /android\.hardware\.location"/,
)

if (xml !== before) {
  writeFileSync(path, xml)
  console.log('android-manifest: backup off, coarse location only, internet on')
} else {
  console.log('android-manifest: already compliant')
}
