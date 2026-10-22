// Copyright (c) 2026 Adyen N.V.

// Suite mode (E2E_EXAMPLE_MODE): `full` (default) runs every registered spec and scenario;
// `stress` runs only example navigation and the validation-harness lifecycle scenarios.
// Backend (E2E_EXAMPLE_BACKEND): `direct` (default, the merchant TEST account behind
// example/index.js) or `netlify` (the MyStore demo backend behind example/index.netlify.js).
const SUITE_MODES = ['full', 'stress'];
const BACKENDS = ['direct', 'netlify'];

function readChoice(name, allowed) {
  const value = (process.env[name] || allowed[0]).trim().toLowerCase();
  if (!allowed.includes(value)) {
    throw new Error(
      `${name} must be one of ${allowed.join(', ')}; got "${process.env[name]}"`
    );
  }
  return value;
}

function getSuiteMode() {
  return readChoice('E2E_EXAMPLE_MODE', SUITE_MODES);
}

function getBackend() {
  return readChoice('E2E_EXAMPLE_BACKEND', BACKENDS);
}

function isStressMode() {
  return getSuiteMode() === 'stress';
}

function isDemoBackend() {
  return getBackend() === 'netlify';
}

/** Runs a business-logic scenario (payments, giftcards, stored methods, lookup, 3DS) in full mode only. */
async function fullModeOnly(name, run) {
  if (isStressMode()) {
    console.log(`==> [Test] SKIP (excluded by stress mode): ${name}`);
    return;
  }
  await run();
}

module.exports = {
  SUITE_MODES,
  BACKENDS,
  getSuiteMode,
  getBackend,
  isStressMode,
  isDemoBackend,
  fullModeOnly,
};
