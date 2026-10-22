// Copyright (c) 2026 Adyen N.V.

const {
  fillCardDetails,
  tapPayButton,
  waitForResultCode,
  tapBackToHome,
} = require('../helpers/checkout');
const { checkForRNErrors, saveScreenshot } = require('../helpers/utils');

const CHECKOUT_READY_TIMEOUT_MS = 120000;

function testId(driver, id) {
  return driver.isAndroid
    ? `android=new UiSelector().resourceId("${id}")`
    : `~${id}`;
}

async function readText(element, driver) {
  return driver.isIOS ? element.getAttribute('label') : element.getText();
}

/** Waits until the fixture app has fetched /paymentMethods and set up its checkout. */
async function waitForCheckoutReady(driver) {
  const status = await driver.$(testId(driver, 'checkout-status'));
  let lastStatus = '';
  try {
    await driver.waitUntil(
      async () => {
        await checkForRNErrors(driver, saveScreenshot);
        if (!(await status.isExisting())) return false;
        lastStatus = (await readText(status, driver)) ?? '';
        if (lastStatus.startsWith('error')) {
          throw new Error(`Checkout setup failed: ${lastStatus}`);
        }
        return lastStatus === 'ready';
      },
      { timeout: CHECKOUT_READY_TIMEOUT_MS, interval: 2000 }
    );
  } catch (error) {
    throw new Error(
      `Checkout did not become ready (last status "${lastStatus}"): ${error.message}`
    );
  }
}

/**
 * Card payment against the MyStore demo backend: the fixture app sets up an advanced checkout
 * from /paymentMethods, embeds the card component and posts the submit data to /payments.
 */
async function testCardPayment(driver) {
  await waitForCheckoutReady(driver);

  const cardButton = await driver.$(testId(driver, 'card-button'));
  await cardButton.waitForDisplayed({ timeout: 15000 });
  await cardButton.click();

  await fillCardDetails(driver);
  await tapPayButton(driver);

  const resultCode = await waitForResultCode(driver);
  if (!/authorised/i.test(resultCode)) {
    throw new Error(`Expected an Authorised result, got "${resultCode}"`);
  }

  await tapBackToHome(driver);

  console.log('==> [Test] SUCCESS: Card component payment Authorised.');
  return true;
}

module.exports = { testCardPayment };
