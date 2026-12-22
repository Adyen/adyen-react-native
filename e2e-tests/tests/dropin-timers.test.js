const { waitForAny, byTestId } = require('../helpers/elements');

const WAIT_TIMEOUT_MS = 60000;
const POLL_INTERVAL_MS = 500;
const DROPIN_ACTIVITY = 'DropInActivity';
const DROPIN_OPEN_MS = 15000;
// Time for the app to render the ticks that follow the return from Drop-in.
const SETTLE_MS = 2000;
// Stopped timers leave a gap about as long as Drop-in was open; running
// timers leave one of about a tick, so half the open time separates the two.
const MAX_TIMER_GAP_MS = DROPIN_OPEN_MS / 2;

async function waitForDropInActivity(driver, expectOpen) {
  const startTime = Date.now();
  let activity;
  while (Date.now() - startTime < WAIT_TIMEOUT_MS) {
    // The activity name can be missing while one activity replaces another.
    activity = await driver.getCurrentActivity();
    if (
      typeof activity === 'string' &&
      activity.includes(DROPIN_ACTIVITY) === expectOpen
    ) {
      return;
    }
    await driver.pause(POLL_INTERVAL_MS);
  }
  throw new Error(
    `Drop-in did not ${expectOpen ? 'open' : 'close'} within ${WAIT_TIMEOUT_MS}ms (current activity: ${activity})`
  );
}

async function readLongestTimerGap(driver, isAndroid) {
  const label = await waitForAny(driver, [byTestId('timer-gap', isAndroid)], {
    timeout: WAIT_TIMEOUT_MS,
  });
  const labelText = await label.getText();
  const match = /(\d+) ms/.exec(labelText);
  if (!match) {
    throw new Error(`cannot read the timer gap from "${labelText}"`);
  }
  return Number(match[1]);
}

/**
 * On Android the app's activity is paused while Drop-in is open, and React
 * Native stops JS timers in a paused activity unless a headless task is
 * running. `fetch` resolves through a timer, so stopped timers hang the
 * payment request made from `onSubmit`.
 */
async function testDropInKeepsTimersRunning(driver, isAndroid) {
  if (!isAndroid) {
    console.log(
      '==> [Test] SKIPPED: JS timers only stop under Drop-in on Android.'
    );
    return;
  }

  const dropInButton = await waitForAny(
    driver,
    [byTestId('dropin-button', isAndroid)],
    { timeout: WAIT_TIMEOUT_MS }
  );
  await dropInButton.click();
  await waitForDropInActivity(driver, true);

  await driver.pause(DROPIN_OPEN_MS);

  await driver.back();
  await waitForDropInActivity(driver, false);
  await driver.pause(SETTLE_MS);

  const longestGap = await readLongestTimerGap(driver, isAndroid);
  if (longestGap === 0) {
    throw new Error('the JS timer never ticked after Drop-in was opened');
  }
  if (longestGap >= MAX_TIMER_GAP_MS) {
    throw new Error(
      `JS timers stopped for ${longestGap}ms while Drop-in was open (limit: ${MAX_TIMER_GAP_MS}ms)`
    );
  }
  console.log(
    `==> [Test] SUCCESS: JS timers kept running while Drop-in was open (longest gap: ${longestGap}ms).`
  );
}

module.exports = { testDropInKeepsTimersRunning };
