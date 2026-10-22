const { createDriver, getConfig } = require('./helpers/driver');
const {
  artifactPath,
  getMetroPort,
  isMetroRunning,
} = require('./helpers/utils');
const {
  loadSecretValues,
  saveFailureArtifacts,
} = require('./helpers/artifacts');
const { relaunchApp } = require('./helpers/app');
const { getBackend, getSuiteMode } = require('./helpers/mode');
const {
  testSessionsComponentsPayment,
} = require('./tests/sessions-components-payment.test');
const {
  testAdvancedCheckoutPayment,
} = require('./tests/advanced-checkout-payment.test');
const { testValidationRoutes } = require('./tests/validation-routes.test');
const {
  testDropInAndUnsupportedFlows,
} = require('./tests/dropin-and-unsupported.test');
const { testExampleNavigation } = require('./tests/example-navigation.test');
const { testCapabilityRoutes } = require('./tests/capability-routes.test');

// Runs payment-flow tests against the real example/ app (unlike run-appium.js, which uses a
// scaffolded fixture app). Reuses helpers/driver.js and helpers/utils.js conventions.
// Environment: PLATFORM_NAME, IOS_UDID, IOS_BUNDLE_ID, APP_PACKAGE, APP_ACTIVITY (.MainActivity),
// APPIUM_PORT (4723), METRO_PORT (8081), E2E_ARTIFACT_DIR (working directory),
// E2E_EXAMPLE_MODE (full | stress), E2E_EXAMPLE_BACKEND (direct | netlify); see helpers/mode.js.
// `stress` specs run in stress mode too; their business scenarios are skipped inside the spec.
const TESTS = [
  {
    name: 'Example navigation smoke',
    run: testExampleNavigation,
    stress: true,
  },
  {
    name: 'Sessions Components (Card)',
    run: testSessionsComponentsPayment,
    stress: false,
  },
  {
    name: 'Advanced Checkout (Card)',
    run: testAdvancedCheckoutPayment,
    stress: false,
  },
  {
    name: 'Drop-in and unsupported outcomes',
    run: testDropInAndUnsupportedFlows,
    stress: false,
  },
  { name: 'Validation routes', run: testValidationRoutes, stress: true },
  { name: 'Capability routes', run: testCapabilityRoutes, stress: true },
];

(async () => {
  const config = getConfig();
  const { isAndroid, appiumPort } = config;
  const metroPort = getMetroPort();
  const mode = getSuiteMode();
  const backend = getBackend();
  const tests = TESTS.filter((test) => mode === 'full' || test.stress);

  console.log(
    `\n==> [Test] Running example app payment tests on ${
      isAndroid ? 'Android' : 'iOS'
    }...`
  );
  console.log(
    `==> [Test] Suite mode ${mode} (${tests.length}/${TESTS.length} specs), backend ${backend}`
  );
  console.log(
    `==> [Test] Appium port ${appiumPort}, Metro port ${metroPort}, artifacts in ${artifactPath(
      ''
    )}`
  );
  // The netlify flavor is a Release build with an embedded bundle, so Metro is not used.
  if (backend === 'direct' && !(await isMetroRunning(metroPort))) {
    console.warn(
      `==> [Test] WARNING: Metro is not answering on port ${metroPort}; the app may load no or a foreign bundle`
    );
  }

  const secrets = loadSecretValues();
  const results = [];
  let driver;

  try {
    relaunchApp(config);
    await new Promise((resolve) =>
      setTimeout(resolve, isAndroid ? 5000 : 3000)
    );

    ({ driver } = await createDriver());

    for (const test of tests) {
      console.log(`\n==> [Test] Running: ${test.name}`);
      try {
        await test.run(driver, isAndroid);
        console.log(`==> [Test] PASS: ${test.name}`);
        results.push({ name: test.name, pass: true });
      } catch (error) {
        console.error(`==> [Test] FAIL: ${test.name}`);
        console.error(error);
        const slug = test.name.replace(/[^a-z0-9]+/gi, '-');
        await saveFailureArtifacts(
          driver,
          {
            pageSourcePath: artifactPath(`appium_page_source_${slug}.xml`),
            screenshotPath: artifactPath(`appium_failure_${slug}.png`),
          },
          secrets
        );
        results.push({ name: test.name, pass: false, error });
      }

      relaunchApp(config);
      await new Promise((resolve) =>
        setTimeout(resolve, isAndroid ? 3000 : 2000)
      );
    }
  } finally {
    if (driver) {
      await driver.deleteSession().catch(() => {});
    }
  }

  console.log('\n==> [Test] Summary');
  for (const result of results) {
    console.log(`${result.pass ? 'PASS' : 'FAIL'} - ${result.name}`);
  }

  if (results.some((result) => !result.pass)) {
    process.exitCode = 1;
  }
})();
