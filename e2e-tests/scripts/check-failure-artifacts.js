#!/usr/bin/env node
// Copyright (c) 2026 Adyen N.V.

// Proves with synthetic credentials that failure artifacts never contain a secret:
// node e2e-tests/scripts/check-failure-artifacts.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  REDACTED,
  loadSecretValues,
  redactSecrets,
  saveFailureArtifacts,
  saveSafeScreenshot,
} = require('../helpers/artifacts');

const FAKE_SECRETS = {
  clientKey: 'test_FAKECLIENTKEY000000000000000000',
  publicKey: '10001|FAKEPUBLICKEY<&>"quoted"',
  demoServerApiKey: 'AQEfakeDemoServerApiKey000000',
  merchantAccount: 'FakeMerchantAccountECOM',
  appleMerchantId: 'merchant.com.fake.placeholder',
};
const FAKE_ENV = { MERCHANT_ACCOUNT: 'FakeEnvOnlyMerchant' };
const xmlEscape = (value) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const SETTINGS_SOURCE = `<hierarchy>
  <XCUIElementTypeStaticText label="Merchant Account" />
  <XCUIElementTypeTextField value="${FAKE_SECRETS.merchantAccount}" />
  <android.widget.EditText text="${FAKE_SECRETS.merchantAccount}" />
  <XCUIElementTypeStaticText label="Card Settings" />
</hierarchy>`;
const LEAKY_SOURCE = `<hierarchy>
  <XCUIElementTypeStaticText label="key ${FAKE_SECRETS.clientKey}" />
  <XCUIElementTypeStaticText label="${xmlEscape(FAKE_SECRETS.publicKey)}" />
  <XCUIElementTypeStaticText label="${FAKE_SECRETS.demoServerApiKey}" />
  <XCUIElementTypeStaticText label="${FAKE_ENV.MERCHANT_ACCOUNT}" />
</hierarchy>`;
const SAFE_SOURCE = `<hierarchy>
  <XCUIElementTypeButton label="Pay €10.00" />
  <XCUIElementTypeStaticText label="validation-status-embedded-ready" />
</hierarchy>`;

function fakeDriver(pageSource) {
  return {
    async getPageSource() {
      if (pageSource instanceof Error) throw pageSource;
      return pageSource;
    },
    async saveScreenshot(file) {
      // Stands in for the pixels: whatever the screen shows ends up in the file.
      fs.writeFileSync(file, `PNG\n${pageSource}`);
    },
  };
}

function assertNoSecret(content, secrets, where) {
  for (const secret of secrets) {
    assert(
      !content.includes(secret) && !content.includes(xmlEscape(secret)),
      `${where} contains a synthetic secret`
    );
  }
}

async function captureConsole(run) {
  const lines = [];
  const original = { error: console.error, log: console.log };
  console.error = console.log = (...args) => lines.push(args.join(' '));
  try {
    return { result: await run(), output: lines.join('\n') };
  } finally {
    Object.assign(console, original);
  }
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-artifact-check-'));
  const secretsFile = path.join(dir, 'secrets.json');
  fs.writeFileSync(secretsFile, JSON.stringify(FAKE_SECRETS));
  const secrets = loadSecretValues({ file: secretsFile, env: FAKE_ENV });
  const allSecrets = [
    FAKE_SECRETS.clientKey,
    FAKE_SECRETS.publicKey,
    FAKE_SECRETS.demoServerApiKey,
    FAKE_SECRETS.merchantAccount,
    FAKE_ENV.MERCHANT_ACCOUNT,
  ];
  assert.deepStrictEqual([...secrets].sort(), [...allSecrets].sort());
  assert.strictEqual(
    loadSecretValues({ file: path.join(dir, 'missing.json'), env: {} }).length,
    0
  );

  const artifactDir = path.join(dir, 'e2e-artifacts');
  fs.mkdirSync(artifactDir);
  const cases = [
    ['settings', SETTINGS_SOURCE, false],
    ['leaky', LEAKY_SOURCE, false],
    ['safe', SAFE_SOURCE, true],
  ];
  const { output } = await captureConsole(async () => {
    for (const [name, source, screenshotExpected] of cases) {
      const outcome = await saveFailureArtifacts(
        fakeDriver(source),
        {
          pageSourcePath: path.join(artifactDir, `${name}.xml`),
          screenshotPath: path.join(artifactDir, `${name}.png`),
        },
        secrets
      );
      assert.deepStrictEqual(
        outcome,
        { pageSourceSaved: true, screenshotSaved: screenshotExpected },
        `${name} failure artifacts`
      );
      assert.strictEqual(
        await saveSafeScreenshot(
          fakeDriver(source),
          path.join(artifactDir, `${name}-safe.png`),
          secrets
        ),
        screenshotExpected,
        `${name} safe screenshot`
      );
    }
    assert.deepStrictEqual(
      await saveFailureArtifacts(
        fakeDriver(new Error('no session')),
        {
          pageSourcePath: path.join(artifactDir, 'unknown.xml'),
          screenshotPath: path.join(artifactDir, 'unknown.png'),
        },
        secrets
      ),
      { pageSourceSaved: false, screenshotSaved: false },
      'an unverifiable screen saves nothing'
    );
  });

  const written = fs.readdirSync(artifactDir).sort();
  assert.deepStrictEqual(written, [
    'leaky.xml',
    'safe-safe.png',
    'safe.png',
    'safe.xml',
    'settings.xml',
  ]);
  for (const file of written) {
    assertNoSecret(
      fs.readFileSync(path.join(artifactDir, file), 'utf8'),
      allSecrets,
      file
    );
  }
  assertNoSecret(output, allSecrets, 'console output');
  const settingsXml = fs.readFileSync(
    path.join(artifactDir, 'settings.xml'),
    'utf8'
  );
  assert(settingsXml.includes('Merchant Account'), 'diagnostics kept');
  assert(settingsXml.includes(REDACTED), 'merchant account masked');
  assert.strictEqual(
    fs.readFileSync(path.join(artifactDir, 'safe.xml'), 'utf8'),
    SAFE_SOURCE,
    'safe page source unchanged'
  );
  assert.strictEqual(redactSecrets('abc', []), 'abc');

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(
    `==> Failure artifacts checked: ${written.length} files, no synthetic secret persisted`
  );
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
