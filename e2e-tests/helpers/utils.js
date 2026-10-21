const fs = require('fs');
const http = require('http');
const { join: joinPath } = require('path');

/** Resolves a file name inside E2E_ARTIFACT_DIR (default: the working directory). */
function artifactPath(fileName) {
  const dir = process.env.E2E_ARTIFACT_DIR || '.';
  fs.mkdirSync(dir, { recursive: true });
  return joinPath(dir, fileName);
}

function getMetroPort() {
  return Number(process.env.METRO_PORT) || 8081;
}

/** Resolves true when a Metro bundler answers its status endpoint on `port`. */
function isMetroRunning(port = getMetroPort()) {
  return new Promise((resolve) => {
    const request = http.get(
      { host: '127.0.0.1', port, path: '/status', timeout: 3000 },
      (response) => {
        let body = '';
        response.on('data', (chunk) => (body += chunk));
        response.on('end', () =>
          resolve(body.includes('packager-status:running'))
        );
      }
    );
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(false));
  });
}

async function saveScreenshot(driver, path = './appium_failure.png') {
  try {
    await driver.saveScreenshot(path);
    console.error(`==> [Test] Saved screenshot to ${path}`);
  } catch (e) {
    console.error('==> [Test] Failed to capture screenshot');
    console.error(e);
  }
}

async function savePageSource(driver, path = './appium_page_source.xml') {
  try {
    const pageSource = await driver.getPageSource();
    console.error(`==> [Test] Page source length: ${pageSource.length}`);
    fs.writeFileSync(path, pageSource, 'utf8');
    console.error(`==> [Test] Saved page source to ${path}`);
  } catch (e) {
    console.error('==> [Test] Failed to capture page source');
    console.error(e);
  }
}

const RN_ERROR_MARKERS = [
  'Unhandled JS Exception',
  'LogBox',
  'RedBox',
  'Unable to resolve module',
  'Invariant Violation',
  'TypeError',
  'ReferenceError',
  'SyntaxError',
];

async function checkForRNErrors(driver, saveScreenshotFn) {
  const pageSource = await driver.getPageSource();
  const hits = RN_ERROR_MARKERS.filter((m) => pageSource.includes(m));
  if (hits.length > 0) {
    if (saveScreenshotFn) {
      await saveScreenshotFn(driver);
    }
    throw new Error(`React Native error screen detected: ${hits.join(', ')}`);
  }
}

module.exports = {
  artifactPath,
  getMetroPort,
  isMetroRunning,
  saveScreenshot,
  savePageSource,
  checkForRNErrors,
  RN_ERROR_MARKERS,
};
