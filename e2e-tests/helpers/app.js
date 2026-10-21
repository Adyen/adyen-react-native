const { execFileSync } = require('child_process');
const { getConfig } = require('./driver');

// The example app reads this launch property to open the hidden validation harness: an iOS
// process argument, or an Android boolean intent extra. The Home menu has no harness entry.
const VALIDATION_HARNESS_ARGUMENT = 'validationHarness';
const HARNESS_MENU_ID = 'validation-route-menu';

function relaunchAndroidApp(
  appPackage,
  appActivity,
  { validationHarness = false } = {}
) {
  execFileSync('adb', ['shell', 'am', 'force-stop', appPackage]);
  execFileSync('adb', [
    'shell',
    'am',
    'start',
    '-n',
    `${appPackage}/${appActivity}`,
    ...(validationHarness ? ['--ez', VALIDATION_HARNESS_ARGUMENT, 'true'] : []),
  ]);
}

function relaunchIOSApp(bundleId, udid, { validationHarness = false } = {}) {
  try {
    // Suppress stdio: app isn't running on the first call, which would otherwise print noise.
    execFileSync('xcrun', ['simctl', 'terminate', udid, bundleId], {
      stdio: 'ignore',
    });
  } catch {
    // Expected on first call.
  }
  execFileSync('xcrun', [
    'simctl',
    'launch',
    udid,
    bundleId,
    ...(validationHarness ? [`-${VALIDATION_HARNESS_ARGUMENT}`] : []),
  ]);
}

function relaunchApp(
  { isAndroid, androidAppPackage, androidAppActivity, iosBundleId, iosUdid },
  options = {}
) {
  if (isAndroid) {
    relaunchAndroidApp(androidAppPackage, androidAppActivity, options);
  } else {
    relaunchIOSApp(iosBundleId, iosUdid, options);
  }
}

function harnessMenuSelector(driver) {
  return driver.isAndroid
    ? `android=new UiSelector().resourceId("${HARNESS_MENU_ID}")`
    : `~${HARNESS_MENU_ID}`;
}

/** Relaunches the app straight into the hidden validation harness and waits for its menu. */
async function openValidationHarness(driver) {
  relaunchApp(getConfig(), { validationHarness: true });
  const menu = await driver.$(harnessMenuSelector(driver));
  await menu.waitForDisplayed({ timeout: 45000 });
}

module.exports = {
  VALIDATION_HARNESS_ARGUMENT,
  relaunchApp,
  openValidationHarness,
};
