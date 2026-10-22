const { createDriver } = require('./helpers/driver');
const { saveScreenshot, savePageSource } = require('./helpers/utils');
const { testDropInButtonVisible } = require('./tests/dropin-visible.test');
const { testCardPayment } = require('./tests/card-payment.test');

const TESTS = [
  { name: 'Drop-in button visible', run: testDropInButtonVisible },
  { name: 'Card component payment', run: testCardPayment },
];

(async () => {
  const { driver, config } = await createDriver();
  const { isAndroid } = config;

  console.log(
    `\n==> [Test] Running tests on ${isAndroid ? 'Android' : 'iOS'}...`
  );

  let passed = 0;
  try {
    for (const { name, run } of TESTS) {
      console.log(`\n==> [Test] START: ${name}`);
      await run(driver, isAndroid);
      passed += 1;
      console.log(`==> [Test] PASS: ${name}`);
    }
  } catch (error) {
    console.error(`==> [Test] FAILURE: ${TESTS[passed].name} failed.`);
    console.error(error);

    await savePageSource(driver);
    await saveScreenshot(driver);

    process.exitCode = 1;
  } finally {
    console.log(`\n==> [Test] ${passed}/${TESTS.length} tests passed.`);
    await driver.deleteSession();
  }
})();
