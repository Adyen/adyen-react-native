#!/usr/bin/env node
// Copyright (c) 2026 Adyen N.V.

// Registers the Adyen launcher activity in the MainActivity.kt of a generated
// React Native CI fixture.
//
// The MainActivity that the React Native template generates is patched instead
// of being replaced by a copy kept in this repository, because the template
// changes between React Native versions. React Native 0.89 removed
// DefaultNewArchitectureEntryPoint.fabricEnabled and creates the activity
// delegate with two arguments, while the same two-argument call turns Fabric
// off before React Native 0.87.
//
// Usage: node configure-main-activity.js [projectDir]

const fs = require('node:fs');
const path = require('node:path');

const MAIN_ACTIVITY_FILE = 'MainActivity.kt';
const JAVA_SOURCES = path.join('android', 'app', 'src', 'main', 'java');
const IMPORTS = [
  'import android.os.Bundle',
  'import com.adyenreactnativesdk.AdyenCheckout',
];
const SET_LAUNCHER_ACTIVITY = 'AdyenCheckout.setLauncherActivity(this)';
const MAIN_ACTIVITY_CLASS = /^[ \t]*(?:\w+[ \t]+)*class[ \t]+MainActivity\b/m;
const PACKAGE_LINE = /^package[ \t]+[\w.]+[ \t]*;?[ \t]*$/m;
const IMPORT_LINE = /^import[ \t]+.+$/gm;
const SUPER_ON_CREATE = /^([ \t]*)super\.onCreate\([^)\n]*\)[ \t]*;?[ \t]*$/m;
const ON_CREATE = /\boverride[ \t]+fun[ \t]+onCreate[ \t]*\(/;
const CLASS_END = /\}\s*$/;
const ON_CREATE_METHOD = [
  '',
  '  override fun onCreate(savedInstanceState: Bundle?) {',
  '    super.onCreate(savedInstanceState)',
  `    ${SET_LAUNCHER_ACTIVITY}`,
  '  }',
  '',
].join('\n');

/** Adds the import lines that are missing, after the last import or the package line. */
function addImports(content, imports = IMPORTS) {
  const lines = content.split('\n').map((line) => line.trim());
  const missing = imports.filter((line) => !lines.includes(line));
  if (missing.length === 0) {
    return content;
  }
  const existing = [...content.matchAll(IMPORT_LINE)];
  const anchor = existing.length
    ? existing[existing.length - 1]
    : content.match(PACKAGE_LINE);
  if (!anchor) {
    throw new Error('No package or import line found in MainActivity');
  }
  const end = anchor.index + anchor[0].length;
  const separator = existing.length ? '\n' : '\n\n';
  return (
    content.slice(0, end) + separator + missing.join('\n') + content.slice(end)
  );
}

/**
 * Calls AdyenCheckout.setLauncherActivity from onCreate of a Kotlin
 * MainActivity. An existing onCreate is extended; otherwise one is added at the
 * end of the class, which must be the last declaration in the file. Content
 * that already makes the call is returned unchanged.
 */
function patchMainActivity(content) {
  if (content.includes(SET_LAUNCHER_ACTIVITY)) {
    return content;
  }
  if (!MAIN_ACTIVITY_CLASS.test(content)) {
    throw new Error('class MainActivity not found');
  }
  let patched;
  if (ON_CREATE.test(content)) {
    if (!SUPER_ON_CREATE.test(content)) {
      throw new Error('onCreate does not call super.onCreate in MainActivity');
    }
    patched = content.replace(
      SUPER_ON_CREATE,
      (call, indent) => `${call}\n${indent}${SET_LAUNCHER_ACTIVITY}`
    );
  } else {
    const end = content.match(CLASS_END);
    if (!end) {
      throw new Error('Closing brace of MainActivity not found');
    }
    patched =
      content.slice(0, end.index).replace(/\s*$/, '\n') +
      ON_CREATE_METHOD +
      content.slice(end.index);
  }
  return addImports(patched);
}

/** Finds MainActivity.kt below a directory; throws unless there is exactly one. */
function findMainActivity(sourcesDir) {
  const found = fs
    .readdirSync(sourcesDir, { recursive: true })
    .map(String)
    .filter((file) => path.basename(file) === MAIN_ACTIVITY_FILE);
  if (found.length !== 1) {
    throw new Error(
      `Expected one ${MAIN_ACTIVITY_FILE} in ${sourcesDir}, found ${found.length}`
    );
  }
  return path.join(sourcesDir, found[0]);
}

function run(projectDir) {
  const file = findMainActivity(path.join(projectDir, JAVA_SOURCES));
  fs.writeFileSync(file, patchMainActivity(fs.readFileSync(file, 'utf8')));
  console.log(`✓ Registered the Adyen launcher activity in ${file}`);
}

if (require.main === module) {
  try {
    run(process.argv[2] || '.');
  } catch (error) {
    console.error('Error configuring MainActivity:', error.message);
    process.exit(1);
  }
}

module.exports = {
  SET_LAUNCHER_ACTIVITY,
  addImports,
  patchMainActivity,
  findMainActivity,
};
