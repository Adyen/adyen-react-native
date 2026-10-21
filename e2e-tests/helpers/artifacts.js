// Copyright (c) 2026 Adyen N.V.

const fs = require('fs');
const { resolve: resolvePath } = require('path');

const SECRETS_FILE = resolvePath(__dirname, '../../example/secrets.json');
const SECRET_FILE_KEYS = [
  'clientKey',
  'publicKey',
  'demoServerApiKey',
  'merchantAccount',
];
const SECRET_ENV_NAMES = [
  'CLIENT_KEY',
  'PUBLIC_KEY',
  'DEMO_SERVER_API_KEY',
  'MERCHANT_ACCOUNT',
];
// Shorter values would mask unrelated page-source text without protecting anything.
const MIN_SECRET_LENGTH = 4;
const REDACTED = '[REDACTED]';
// The Settings screen shows the merchant account as editable text.
const SENSITIVE_SCREEN_MARKERS = ['Merchant Account'];
const XML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

function readSecretsFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Collects credential values from the secrets file and the environment, in memory only.
 * Callers must never print the returned values.
 */
function loadSecretValues({ file = SECRETS_FILE, env = process.env } = {}) {
  const fromFile = readSecretsFile(file);
  const candidates = [
    ...SECRET_FILE_KEYS.map((key) => fromFile[key]),
    ...SECRET_ENV_NAMES.map((name) => env[name]),
  ];
  const values = candidates.filter(
    (value) => typeof value === 'string' && value.length >= MIN_SECRET_LENGTH
  );
  return [...new Set(values)];
}

function secretVariants(secrets) {
  const variants = secrets.flatMap((value) => [
    value,
    value.replace(/[&<>"']/g, (char) => XML_ESCAPES[char]),
  ]);
  // Longest first, so a secret that contains another one is masked whole.
  return [...new Set(variants)].sort((a, b) => b.length - a.length);
}

function redactSecrets(text, secrets) {
  return secretVariants(secrets).reduce(
    (result, variant) => result.split(variant).join(REDACTED),
    text
  );
}

function containsSecret(text, secrets) {
  return secretVariants(secrets).some((variant) => text.includes(variant));
}

/** True when a screenshot of this screen could show a credential. */
function isSensitiveScreen(pageSource, secrets) {
  return (
    SENSITIVE_SCREEN_MARKERS.some((marker) => pageSource.includes(marker)) ||
    containsSecret(pageSource, secrets)
  );
}

async function readPageSource(driver) {
  try {
    return await driver.getPageSource();
  } catch (e) {
    console.error('==> [Test] Failed to capture page source');
    console.error(e);
    return undefined;
  }
}

async function captureScreenshot(driver, path, pageSource, secrets) {
  // Without a page source the screen cannot be checked, so nothing is saved.
  if (pageSource === undefined) {
    console.error(
      `==> [Test] Skipped screenshot ${path}: the screen could not be checked for credentials`
    );
    return false;
  }
  if (isSensitiveScreen(pageSource, secrets)) {
    console.error(
      `==> [Test] Skipped screenshot ${path}: the screen shows credentials`
    );
    return false;
  }
  try {
    await driver.saveScreenshot(path);
    console.error(`==> [Test] Saved screenshot to ${path}`);
    return true;
  } catch (e) {
    console.error('==> [Test] Failed to capture screenshot');
    console.error(e);
    return false;
  }
}

/**
 * Saves the page source with credentials masked, and a screenshot unless the screen shows
 * credentials (for example Settings).
 */
async function saveFailureArtifacts(
  driver,
  { pageSourcePath, screenshotPath },
  secrets = loadSecretValues()
) {
  const pageSource = await readPageSource(driver);
  let pageSourceSaved = false;
  if (pageSource !== undefined && pageSourcePath) {
    try {
      fs.writeFileSync(
        pageSourcePath,
        redactSecrets(pageSource, secrets),
        'utf8'
      );
      pageSourceSaved = true;
      console.error(
        `==> [Test] Saved redacted page source to ${pageSourcePath}`
      );
    } catch (e) {
      console.error('==> [Test] Failed to write page source');
      console.error(e);
    }
  }
  const screenshotSaved = screenshotPath
    ? await captureScreenshot(driver, screenshotPath, pageSource, secrets)
    : false;
  return { pageSourceSaved, screenshotSaved };
}

/** Saves a screenshot only when the current screen shows no credentials. */
async function saveSafeScreenshot(driver, path, secrets = loadSecretValues()) {
  const pageSource = await readPageSource(driver);
  return captureScreenshot(driver, path, pageSource, secrets);
}

module.exports = {
  REDACTED,
  loadSecretValues,
  redactSecrets,
  isSensitiveScreen,
  saveFailureArtifacts,
  saveSafeScreenshot,
};
