import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTabs } from '../microclient/tabs-state.cjs';
import {
  ANDROID_CHANNELS,
  isAndroidChannel,
  createAndroidAccountStore,
  xiaomiCipher,
  vivoCipher,
  vivoRoster,
  parseSavedXiaomiJSON,
  makeQrSvgDataUrl
} from '../microclient/android-channels.cjs';
import { mountStartPage } from '../microclient/start-page-shell.cjs';

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sgs-start-page-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const mockProtect = async (op, buf) => {
  if (op === 'Protect') return Buffer.from(buf.toString('base64'), 'ascii');
  if (op === 'Unprotect') return Buffer.from(buf.toString('ascii'), 'base64');
  throw new Error('bad op');
};

test('android account store persists encrypted records and never leaks secrets to listPublic', async t => {
  const dir = tempDir(t);
  const store = createAndroidAccountStore(() => dir, mockProtect);
  await store.upsert({
    channel: 'xiaomi',
    uuid: '1234567890',
    st: 'super-secret-service-token',
    appAccountId: '99887766'
  });
  await store.upsert({
    channel: 'huawei',
    userId: 'hw_player_001',
    accessToken: 'hw-secret-access',
    refreshToken: 'hw-secret-refresh',
    nickName: '华为测试号'
  });
  await store.upsert({
    channel: 'vivo',
    id: 'sub:' + 'a'.repeat(32),
    nickName: '小号一号',
    role: '测试角色',
    level: '120',
    suffix: '9f2a'
  });

  const pub = await store.listPublic();
  assert.equal(pub.length, 3);
  for (const item of pub) {
    assert.equal('st' in item, false);
    assert.equal('accessToken' in item, false);
    assert.equal('refreshToken' in item, false);
    assert.match(item.tabKey, /^[a-f0-9]{24}$/);
  }

  const renamed = await store.rename('xiaomi', '1234567890', '小米主力号');
  assert.equal(renamed.title, '小米主力号');
  assert.equal(renamed.label, '小米主力号');

  // Re-instantiate store from disk to verify persistence
  const reloaded = createAndroidAccountStore(() => dir, mockProtect);
  const mi = await reloaded.get('xiaomi', '1234567890');
  assert.equal(mi.label, '小米主力号');
  assert.equal(mi.st, 'super-secret-service-token');

  const removedKey = await reloaded.remove('huawei', 'hw_player_001');
  assert.match(removedKey, /^[a-f0-9]{24}$/);
  assert.equal((await reloaded.listPublic('huawei')).length, 0);
});

test('xiaomi and vivo ciphers, JSON parser, vivo roster, and QR SVG generator work cleanly', () => {
  const plain = 'accountType=4&code=abc123&isSaveSt=true&appid=2000202';
  const enc = xiaomiCipher(plain, false);
  assert.equal(xiaomiCipher(enc, true), plain);

  const union = vivoCipher.unionCipher();
  const payload = 'gamePackage=com.yoka.sgsol.vivo&subOpenId=12345';
  const wrapped = union.encrypt(payload);
  assert.equal(union.decrypt(wrapped), payload);

  const parsed = parseSavedXiaomiJSON(JSON.stringify({ xiaomiOAuth: { uuid: '111', st: '222' } }));
  assert.deepEqual(parsed.oauth, { uuid: '111', st: '222' });

  const roster = vivoRoster({
    data: {
      accountRealName: true,
      subAccounts: [
        { subOpenId: 'sub_abc_1111', nickName: '大号', subRole: '主公', subLevel: '150', frozenFlag: 0 },
        { subOpenId: 'sub_def_2222', nickName: '小号', subRole: '忠臣', subLevel: '88', frozenFlag: 0 }
      ]
    }
  });
  assert.equal(roster.profiles.size, 2);

  const svgUri = makeQrSvgDataUrl('https://example.test/qr');
  assert.ok(svgUri.startsWith('data:image/svg+xml;base64,'));
});

test('tabs-state always starts on start page and restoreAll only reopens PC tabs', t => {
  const dir = tempDir(t);
  const allChannels = [{ id: 1 }, { id: 3 }, { id: 5 }, { id: 9 }, ...ANDROID_CHANNELS];
  const layout = createTabs(dir, allChannels, 1);
  const p4399 = layout.create(3).active;
  const mi = layout.create('xiaomi').active;
  assert.equal(isAndroidChannel('xiaomi'), true);
  assert.equal(isAndroidChannel(1), false);

  // Restart always boots into Start Page (all tabs closed)
  const restarted = createTabs(dir, allChannels, 1);
  assert.equal(restarted.current().active, null);
  assert.equal(restarted.current().tabs.find(tab => tab.id === 'primary').open, false);
  assert.equal(restarted.current().tabs.find(tab => tab.id === p4399).open, false);
  assert.equal(restarted.current().tabs.find(tab => tab.id === mi).open, false);

  // restoreAll() reopens PC tabs only, leaving Android tabs closed
  restarted.restoreAll();
  assert.equal(restarted.current().tabs.find(tab => tab.id === 'primary').open, true);
  assert.equal(restarted.current().tabs.find(tab => tab.id === p4399).open, true);
  assert.equal(restarted.current().tabs.find(tab => tab.id === mi).open, false);
});

test('mountStartPage serializes cleanly as a standalone function', () => {
  const source = `(${mountStartPage.toString()})`;
  assert.doesNotThrow(() => new Function(`return ${source};`));
});
