import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import MicroclientWindowPreferences from '../microclient/window-preferences.cjs';
const require = createRequire(import.meta.url);
const host = fs.readFileSync('microclient/host.cjs', 'utf8');

test('microclient main window uses the automatic size once, capped to small displays', t => {
  const profile = fs.mkdtempSync(join(tmpdir(), 'sgs-window-size-'));
  t.after(() => fs.rmdirSync(profile));
  for (const [physicalWidth, physicalHeight, scale, expected] of [
    [3840, 2160, 1, [1920, 1080]],
    [3840, 2160, 1.5, [1280, 720]],
    [3840, 2160, 2, [960, 540]],
    [1920, 1080, 1, [1400, 820]],
    [2560, 1440, 1, [1400, 820]],
    [5120, 1440, 1, [2560, 820]],
    [1024, 768, 1, [1024, 768]],
  ]) {
    const app = new EventEmitter(), calls = [];
    app.getPath = () => profile;
    const bounds = { x: -2560, y: 0, width: 1400, height: 820 };
    const electron = { app, ipcMain: { on() {}, handle() {} }, screen: {
      getDisplayMatching(value) {
        assert.equal(value, bounds);
        return { size: { width: physicalWidth / scale, height: physicalHeight / scale }, scaleFactor: scale };
      }
    } };
    vm.runInNewContext(host, { URL, Buffer, MicroclientWindowPreferences, __dirname: '.', require(id) {
      if (id === 'electron') return electron;
      if (id === 'fs') return { readFileSync: () => '// fixture' };
      return require(id);
    } });
    app.emit('browser-window-created', {}, { getBounds: () => bounds, setSize: (...size) => calls.push(size), center: () => calls.push('center') });
    assert.deepEqual(calls, [expected, 'center']);
    app.emit('browser-window-created', {}, { getBounds() { throw Error('popup must not be resized'); } });
    assert.equal(calls.length, 2);
  }
});

test('startup presets use physical pixels, save for next launch and adapt to another monitor', t => {
  const profile = fs.mkdtempSync(join(tmpdir(), 'sgs-window-prefs-'));
  t.after(() => { fs.unlinkSync(join(profile, 'sgs-toolbox-window-prefs.json')); fs.rmdirSync(profile); });
  const main = (result = []) => ({
    webContents: {}, getBounds: () => ({}),
    setBounds: bounds => result.push(bounds), setSize: (...size) => result.push(size), center: () => result.push('center')
  });
  const display = { bounds: { x: -2560, y: 100 }, size: { width: 2560, height: 1440 }, scaleFactor: 1.5 };
  const setup = () => MicroclientWindowPreferences.createWindowPreferences({
    app: { getPath: () => profile }, screen: { getDisplayMatching: () => display }
  });
  const calls = [];
  const first = main(calls), prefs = setup();
  prefs.apply(first);
  const state = prefs.handle({ action: 'window:settings' });
  assert.equal(state.selected, 'auto');
  assert.deepEqual(state.screen, { width: 3840, height: 2160 });
  assert.deepEqual(state.presets.map(preset => preset.id), [
    '640x480', '800x600', '1024x768', '1280x720', '1366x768', '1600x900', '1920x1080',
    '1920x1200', '2560x1440', '2560x1600', '3440x1440'
  ]);
  assert.ok(prefs.owns(first.webContents));
  assert.equal(prefs.owns(main().webContents), false);
  assert.throws(() => prefs.handle({ action: 'window:set-startup-size', mode: '5120x2880' }), /不适用/);
  for (const mode of ['1921x1081','960x540']) {
    const custom = prefs.handle({ action: 'window:set-startup-size', mode });
    assert.equal(custom.selected, mode);
    assert.ok(custom.presets.some(p => p.id === mode));
  }
  for (const mode of ['0639x540','639x480','640x479','abc','960x540.5','960x540x2']) {
    assert.throws(() => prefs.handle({ action: 'window:set-startup-size', mode }), /不适用/);
  }
  assert.equal(prefs.handle({ action: 'window:set-startup-size', mode: '1920x1080' }).selected, '1920x1080');
  assert.deepEqual(calls, [[1280, 720], 'center']);

  const restarted = [];
  setup().apply(main(restarted));
  assert.deepEqual(restarted, [{ x: -1920, y: 460, width: 1280, height: 720 }]);

  fs.writeFileSync(join(profile, 'sgs-toolbox-window-prefs.json'), JSON.stringify({ startupSize: '960x540' }));
  const legacy = [], legacyPrefs = setup();
  legacyPrefs.apply(main(legacy));
  assert.deepEqual(legacy, [{ x: -1600, y: 640, width: 640, height: 360 }]);
  assert.equal(legacyPrefs.handle({ action: 'window:set-startup-size', mode: '960x540' }).selected, '960x540');
  assert.ok(legacyPrefs.handle({ action: 'window:settings' }).presets.some(preset => preset.id === '960x540'));
  assert.equal(legacyPrefs.handle({ action: 'window:set-startup-size', mode: '1920x1080' }).presets.some(preset => preset.id === '960x540'), false);

  const small = [];
  display.bounds = { x: 50, y: -30 };
  display.size = { width: 1366, height: 768 };
  display.scaleFactor = 1;
  const moved = setup();
  moved.apply(main(small));
  assert.deepEqual(small, [[1366, 768], 'center']);
  assert.equal(moved.handle({ action: 'window:settings' }).available, false);
  assert.equal(moved.handle({ action: 'window:set-startup-size', mode: 'screen' }).selected, 'screen');
  const native = [];
  setup().apply(main(native));
  assert.deepEqual(native, [{ x: 50, y: -30, width: 1366, height: 768 }]);
});
