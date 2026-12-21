// Copyright (c) 2026 Adyen N.V.

// Tests for e2e-tests/scripts/configure-main-activity.js. They live here
// because Jest ignores the e2e-tests directory (testPathIgnorePatterns).

import { describe, expect, it } from '@jest/globals';
import { spawnSync } from 'child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

const SCRIPT = resolve(
  __dirname,
  '../../e2e-tests/scripts/configure-main-activity.js'
);

const mainActivity = require(SCRIPT);

const IMPORT_BUNDLE = 'import android.os.Bundle';
const IMPORT_ADYEN = 'import com.adyenreactnativesdk.AdyenCheckout';
const SET_LAUNCHER_ACTIVITY = 'AdyenCheckout.setLauncherActivity(this)';

// MainActivity of the React Native template up to 0.88.
const TEMPLATE_WITH_FABRIC_FLAG = `package com.testproject

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "TestProject"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
`;

// MainActivity of the React Native template from 0.89.
const TEMPLATE_WITHOUT_FABRIC_FLAG = `package com.testproject

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "TestProject"

  /**
   * Returns the instance of the [ReactActivityDelegate].
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName)
}
`;

const TEMPLATE_WITH_ON_CREATE = `package com.testproject

import android.os.Bundle
import com.facebook.react.ReactActivity

class MainActivity : ReactActivity() {
    override fun getMainComponentName(): String = "TestProject"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(null)
    }
}
`;

const count = (content: string, part: string) => content.split(part).length - 1;

describe('patchMainActivity', () => {
  it.each([
    ['up to 0.88', TEMPLATE_WITH_FABRIC_FLAG],
    ['from 0.89', TEMPLATE_WITHOUT_FABRIC_FLAG],
  ])('adds onCreate to the template %s', (_name, template) => {
    const patched: string = mainActivity.patchMainActivity(template);

    expect(patched).toContain(
      [
        '  override fun onCreate(savedInstanceState: Bundle?) {',
        '    super.onCreate(savedInstanceState)',
        `    ${SET_LAUNCHER_ACTIVITY}`,
        '  }',
        '}',
        '',
      ].join('\n')
    );
    expect(patched.endsWith('}\n')).toBe(true);
    expect(count(patched, '{')).toBe(count(patched, '}'));
  });

  it.each([
    ['up to 0.88', TEMPLATE_WITH_FABRIC_FLAG],
    ['from 0.89', TEMPLATE_WITHOUT_FABRIC_FLAG],
  ])('keeps the rest of the template %s', (_name, template) => {
    const patched: string = mainActivity.patchMainActivity(template);
    const addedImports = `\n${IMPORT_BUNDLE}\n${IMPORT_ADYEN}`;
    const addedMethod = [
      '',
      '  override fun onCreate(savedInstanceState: Bundle?) {',
      '    super.onCreate(savedInstanceState)',
      `    ${SET_LAUNCHER_ACTIVITY}`,
      '  }',
      '',
    ].join('\n');

    expect(count(patched, addedImports)).toBe(1);
    expect(count(patched, addedMethod)).toBe(1);
    expect(patched.replace(addedImports, '').replace(addedMethod, '')).toBe(
      template
    );
  });

  it('keeps the delegate of the template', () => {
    expect(mainActivity.patchMainActivity(TEMPLATE_WITH_FABRIC_FLAG)).toContain(
      'DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)'
    );
    expect(
      mainActivity.patchMainActivity(TEMPLATE_WITHOUT_FABRIC_FLAG)
    ).toContain('DefaultReactActivityDelegate(this, mainComponentName)\n');
  });

  it('adds the imports after the last import', () => {
    const patched: string = mainActivity.patchMainActivity(
      TEMPLATE_WITHOUT_FABRIC_FLAG
    );

    expect(patched).toContain(
      [
        'import com.facebook.react.defaults.DefaultReactActivityDelegate',
        IMPORT_BUNDLE,
        IMPORT_ADYEN,
        '',
        'class MainActivity : ReactActivity() {',
      ].join('\n')
    );
  });

  it('extends an existing onCreate and keeps its indentation', () => {
    const patched: string = mainActivity.patchMainActivity(
      TEMPLATE_WITH_ON_CREATE
    );

    expect(patched).toContain(
      `        super.onCreate(null)\n        ${SET_LAUNCHER_ACTIVITY}\n    }`
    );
    expect(count(patched, 'override fun onCreate(')).toBe(1);
    expect(count(patched, IMPORT_BUNDLE)).toBe(1);
    expect(count(patched, IMPORT_ADYEN)).toBe(1);
  });

  it('adds the imports after the package line when there are none', () => {
    const patched: string = mainActivity.patchMainActivity(
      'package com.testproject\n\nclass MainActivity : com.facebook.react.ReactActivity() {\n}\n'
    );

    expect(patched).toContain(
      `package com.testproject\n\n${IMPORT_BUNDLE}\n${IMPORT_ADYEN}\n\nclass MainActivity`
    );
  });

  it('is idempotent', () => {
    const once = mainActivity.patchMainActivity(TEMPLATE_WITHOUT_FABRIC_FLAG);

    expect(mainActivity.patchMainActivity(once)).toBe(once);
  });

  it('fails when there is no MainActivity class', () => {
    expect(() =>
      mainActivity.patchMainActivity('package com.testproject\n')
    ).toThrow('class MainActivity not found');
  });

  it('fails when onCreate does not call super.onCreate', () => {
    expect(() =>
      mainActivity.patchMainActivity(
        TEMPLATE_WITH_ON_CREATE.replace('super.onCreate(null)', 'init()')
      )
    ).toThrow('onCreate does not call super.onCreate');
  });
});

describe('CLI', () => {
  const withProject = (
    files: Record<string, string>,
    check: (dir: string) => void
  ) => {
    const dir = mkdtempSync(join(tmpdir(), 'main-activity-'));
    try {
      for (const [file, content] of Object.entries(files)) {
        const target = join(dir, 'android/app/src/main/java', file);
        mkdirSync(join(target, '..'), { recursive: true });
        writeFileSync(target, content);
      }
      check(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('patches the MainActivity.kt of a project', () => {
    const file = 'com/testproject/MainActivity.kt';
    withProject(
      {
        [file]: TEMPLATE_WITHOUT_FABRIC_FLAG,
        'com/testproject/MainApplication.kt': 'package com.testproject\n',
      },
      (dir) => {
        const result = spawnSync('node', [SCRIPT, dir], { encoding: 'utf8' });

        expect(result.status).toBe(0);
        expect(
          readFileSync(join(dir, 'android/app/src/main/java', file), 'utf8')
        ).toBe(mainActivity.patchMainActivity(TEMPLATE_WITHOUT_FABRIC_FLAG));
      }
    );
  });

  it('fails when the project has no MainActivity.kt', () => {
    withProject(
      { 'com/testproject/MainApplication.kt': 'package com.testproject\n' },
      (dir) => {
        const result = spawnSync('node', [SCRIPT, dir], { encoding: 'utf8' });

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('Expected one MainActivity.kt');
      }
    );
  });
});
