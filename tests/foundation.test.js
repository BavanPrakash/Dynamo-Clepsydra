import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GAME_CONFIG } from '../src/core/index.js';
import { SYSTEMS_LAYER } from '../src/systems/index.js';
import { ENTITIES_LAYER } from '../src/entities/index.js';
import { LEVELS_LAYER } from '../src/levels/index.js';
import { UI_LAYER } from '../src/ui/index.js';
import { FOUNDATION_LAYERS, locateGameCanvas } from '../src/main.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');

function readProjectFile(relativePath) {
  return readFileSync(resolve(ROOT_DIR, relativePath), 'utf8');
}

test('package.json is configured for dynamo-clepsydra with ESM and node:test', () => {
  const pkg = JSON.parse(readProjectFile('package.json'));

  assert.equal(pkg.name, 'dynamo-clepsydra');
  assert.equal(pkg.type, 'module');
  assert.match(pkg.scripts.test, /^node --test\b/);
  assert.equal(typeof pkg.scripts.dev, 'string');
  assert.ok(pkg.scripts.dev.length > 0);
  assert.equal(pkg.dependencies, undefined);
});

test('expected project directories and foundation files exist', () => {
  const expectedFiles = [
    'index.html',
    'style.css',
    'package.json',
    'README.md',
    '.gitignore',
    'src/main.js',
    'src/core/config.js',
    'src/core/index.js',
    'src/systems/index.js',
    'src/entities/index.js',
    'src/levels/index.js',
    'src/ui/index.js',
    'tests/foundation.test.js'
  ];

  const expectedDirs = [
    'src',
    'src/core',
    'src/systems',
    'src/entities',
    'src/levels',
    'src/ui',
    'assets',
    'assets/images',
    'assets/audio',
    'tests'
  ];

  for (const file of expectedFiles) {
    const fullPath = resolve(ROOT_DIR, file);
    assert.ok(existsSync(fullPath), `Missing file: ${file}`);
    assert.ok(statSync(fullPath).isFile(), `Expected file: ${file}`);
  }

  for (const dir of expectedDirs) {
    const fullPath = resolve(ROOT_DIR, dir);
    assert.ok(existsSync(fullPath), `Missing directory: ${dir}`);
    assert.ok(statSync(fullPath).isDirectory(), `Expected directory: ${dir}`);
  }
});

test('index.html and style.css provide the canvas entry point and dark industrial base styles', () => {
  const html = readProjectFile('index.html');
  const css = readProjectFile('style.css');

  assert.match(html, /<title>Dynamo Clepsydra<\/title>/);
  assert.match(html, /<link\s+rel="stylesheet"\s+href="\.\/style\.css"/);
  assert.match(html, /<canvas[\s\S]*id="game-canvas"/);
  assert.match(html, /<script\s+type="module"\s+src="\.\/src\/main\.js"><\/script>/);

  assert.match(css, /:root\s*\{/);
  assert.match(css, /#game-canvas\s*\{/);
});

test('foundational ES module exports are structured and freeze-safe', () => {
  assert.equal(GAME_CONFIG.id, 'dynamo-clepsydra');
  assert.equal(GAME_CONFIG.title, 'Dynamo Clepsydra');
  assert.equal(GAME_CONFIG.stage, 'foundation');
  assert.equal(GAME_CONFIG.canvasId, 'game-canvas');
  assert.equal(GAME_CONFIG.totalLevels, 5);
  assert.equal(GAME_CONFIG.shadowDelaySeconds, 3);
  assert.ok(Object.isFrozen(GAME_CONFIG));

  assert.deepEqual(
    FOUNDATION_LAYERS.map((layer) => layer.name),
    ['systems', 'entities', 'levels', 'ui']
  );

  for (const layer of [SYSTEMS_LAYER, ENTITIES_LAYER, LEVELS_LAYER, UI_LAYER]) {
    assert.equal(layer.status, 'foundation');
    assert.ok(Object.isFrozen(layer));
  }

  assert.deepEqual(LEVELS_LAYER.registeredLevels, []);
  assert.equal(locateGameCanvas(undefined), null);
});
