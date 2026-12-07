/**
 * App Store submission gates that live in config and source, so a later change
 * can't quietly reintroduce a known rejection reason.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

describe('privacy manifest (PrivacyInfo.xcprivacy)', () => {
  const manifest = appJson.ios.privacyManifests;

  test('declares no tracking', () => {
    expect(manifest.NSPrivacyTracking).toBe(false);
    expect(manifest.NSPrivacyTrackingDomains).toEqual([]);
  });

  test('declares the required-reason API categories React Native uses', () => {
    const categories = manifest.NSPrivacyAccessedAPITypes.map((t) => t.NSPrivacyAccessedAPIType);
    expect(categories).toEqual(
      expect.arrayContaining([
        'NSPrivacyAccessedAPICategoryUserDefaults',
        'NSPrivacyAccessedAPICategoryFileTimestamp',
        'NSPrivacyAccessedAPICategorySystemBootTime',
        'NSPrivacyAccessedAPICategoryDiskSpace',
      ])
    );
    for (const entry of manifest.NSPrivacyAccessedAPITypes) {
      expect(entry.NSPrivacyAccessedAPITypeReasons.length).toBeGreaterThan(0);
    }
  });

  test('collected data is never used for tracking', () => {
    for (const entry of manifest.NSPrivacyCollectedDataTypes) {
      expect(entry.NSPrivacyCollectedDataTypeTracking).toBe(false);
    }
  });
});

test('permission purpose strings are specific, and no microphone access is requested', () => {
  const plist = appJson.ios.infoPlist;
  for (const key of ['NSCameraUsageDescription', 'NSPhotoLibraryUsageDescription']) {
    expect(plist[key]).toMatch(/book/i);
  }
  expect(plist.NSMicrophoneUsageDescription).toBeUndefined();
  const picker = appJson.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-image-picker');
  expect(picker[1].microphonePermission).toBe(false);
});

test('legal links point at the app\'s own published terms and policy over HTTPS', () => {
  const source = read('constants/legal.ts');
  expect(source).not.toMatch(/stdeula/);
  expect(source).toMatch(/TERMS_OF_USE: `\$\{LEGAL_SITE\}\/terms-of-use`/);
  expect(source).toMatch(/LEGAL_SITE = 'https:\/\//);
});

test('legal documents have no unfilled placeholders', () => {
  for (const file of ['legal/terms-of-use.md', 'legal/privacy-policy.md']) {
    expect(read(file)).not.toMatch(/\[YOUR |TODO|TBD/);
  }
});

test('premium benefits list only features that exist', () => {
  const source = read('services/revenuecat.ts');
  const list = source.match(/PREMIUM_FEATURES = \[([\s\S]*?)\]/)[1];
  expect(list).not.toMatch(/ads/i);
  expect(list).not.toMatch(/priority/i);
});

test('photos go to Google Cloud Vision only after consent', () => {
  const source = read('services/shelfScan.ts');
  const consent = source.indexOf('ensureOcrConsent()');
  const upload = source.indexOf("bookApi({ kind: 'ocr'");
  expect(consent).toBeGreaterThan(-1);
  expect(consent).toBeLessThan(upload);
});
