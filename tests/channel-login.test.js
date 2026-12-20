import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { installChannelLogin, isChannelExternalHost } from '../src/core/channel-login.js';
import { userscriptHeader } from '../tools/distribution-build.mjs';

async function withDom(url, fn) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div class="login-box"></div></body></html>', {
    url,
    runScripts: 'dangerously',
  });
  const keys = ['window', 'document', 'location', 'MutationObserver', 'CustomEvent', 'Event', 'MessageEvent'];
  const prev = new Map(keys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const k of keys) {
    Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: dom.window[k] });
  }
  try {
    return await fn(dom);
  } finally {
    for (const [k, desc] of prev) {
      if (desc) Object.defineProperty(globalThis, k, desc);
      else delete globalThis[k];
    }
    dom.window.close();
  }
}

const flushMessages = () => new Promise(resolve => setTimeout(resolve, 25));

function makeStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    gmGetValue: (k, d) => (map.has(k) ? map.get(k) : d),
    gmSetValue: (k, v) => map.set(k, v),
    gmDeleteValue: (k) => map.delete(k),
  };
}

test('userscriptHeader includes channel match, grant and connect rules', () => {
  for (const edition of ['dev', 'full', 'lite']) {
    const header = userscriptHeader({ edition, version: '0.6.560', toolboxSvg: '' });
    assert.match(header, /@match\s+https:\/\/id\.heytap\.com\/\*/);
    assert.match(header, /@match\s+https:\/\/joint\.vivo\.com\.cn\/game-subaccount-login\*/);
    assert.match(header, /@match\s+https:\/\/\*\.cloud\.huawei\.com\/\*/);
    assert.match(header, /@grant\s+GM_getValue/);
    assert.match(header, /@grant\s+GM_setValue/);
    assert.match(header, /@grant\s+GM_deleteValue/);
    assert.match(header, /@grant\s+unsafeWindow/);
    assert.match(header, /@connect\s+ol-sdk-login\.sanguosha\.com/);
    assert.match(header, /@connect\s+gamecenter-api-drcn\.hispace\.hihonorcloud\.com/);
  }
});

test('isChannelExternalHost identifies external OAuth hosts only', () => {
  assert.equal(isChannelExternalHost('game.xiaomi.com'), true);
  assert.equal(isChannelExternalHost('id.heytap.com'), true);
  assert.equal(isChannelExternalHost('id-cn.heytap.com'), true);
  assert.equal(isChannelExternalHost('joint.vivo.com.cn'), true);
  assert.equal(isChannelExternalHost('oauth-login.cloud.huawei.com'), true);
  assert.equal(isChannelExternalHost('web.sanguosha.com'), false);
  assert.equal(isChannelExternalHost('127.0.0.1'), false);
});

test('Xiaomi callback writes bridge payload and returns external-handled', () => {
  withDom('https://game.xiaomi.com/oauthcallback/mioauth?code=MI_CODE_1&state=ST_1', () => {
    const store = makeStore();
    const state = installChannelLogin(store);
    assert.equal(state, 'external-handled');
    const cb = JSON.parse(store.map.get('sgs-ol-xiaomi-lab-cb-v1'));
    assert.equal(cb.channel, 'xiaomi');
    assert.equal(cb.code, 'MI_CODE_1');
    assert.equal(cb.state, 'ST_1');
  });
});

test('OPPO callback bridges through injectScript in DOM sandbox mode', async () => {
  await withDom('https://id.heytap.com/profile.html', async dom => {
    const store = makeStore({
      'sgs-ol-channel-pending-auth-v1': JSON.stringify({ channel: 'oppo', state: 'OPPO_ST_1', at: Date.now() }),
    });
    const state = installChannelLogin({
      ...store,
      injectScript: src => dom.window.eval(src),
    });
    assert.equal(state, 'external-handled');

    // Forged message without valid token must be ignored
    dom.window.postMessage({ type: 'sgs-channel-oppo', token: 'wrong', payload: { ssoid: 'FAKE' } }, 'https://id.heytap.com');
    await flushMessages();
    assert.equal(store.map.has('sgs-ol-xiaomi-lab-cb-v1'), false);

    // Real page JSON.parse decryption triggers bridge
    dom.window.JSON.parse('{"data":{"userId":"90012345","userName":"欢太测试"}}');
    await flushMessages();
    const cb = JSON.parse(store.map.get('sgs-ol-xiaomi-lab-cb-v1'));
    assert.equal(cb.channel, 'oppo');
    assert.equal(cb.state, 'OPPO_ST_1');
    assert.equal(cb.ssoid, '90012345');
    assert.equal(cb.nickName, '欢太测试');
    assert.equal(store.map.has('sgs-ol-channel-pending-auth-v1'), false);
  });
});

test('Huawei callback bridges through injectScript in DOM sandbox mode', async () => {
  await withDom('https://oauth-login.cloud.huawei.com/oauth2/v3/authorize', async dom => {
    const store = makeStore({
      'sgs-ol-channel-pending-auth-v1': JSON.stringify({ channel: 'huawei', state: 'HW_ST_1', at: Date.now() }),
    });
    const state = installChannelLogin({
      ...store,
      injectScript: src => dom.window.eval(src),
    });
    assert.equal(state, 'external-handled');
    dom.window.JSON.parse('{"code":"com.huawei.apps.100061571:/oauth2redirect?code=HW_CODE_99"}');
    await flushMessages();
    const cb = JSON.parse(store.map.get('sgs-ol-xiaomi-lab-cb-v1'));
    assert.equal(cb.channel, 'huawei');
    assert.equal(cb.state, 'HW_ST_1');
    assert.equal(cb.code, 'HW_CODE_99');
  });
});

test('Game page pay guard activates only for channel accounts and avoids duplicates', async () => {
  await withDom('https://web.sanguosha.com/220/h5_2/index_210000.php?account=xiaomi_12345', dom => {
    const store = makeStore();
    let injected = 0;
    const injectScript = src => { injected += 1; dom.window.eval(src); };
    assert.equal(installChannelLogin({ ...store, injectScript }), 'game-guard');
    assert.equal(installChannelLogin({ ...store, injectScript }), 'game-guard');
    assert.equal(injected, 1);

    dom.window.callIFrame?.(800, 600, 'https://pay.sanguosha.com/order/create', true, 'pay');
    const toast = dom.window.document.getElementById('sgs-ol-xiaomi-pay-guard-toast');
    assert.ok(toast);
    assert.match(toast.textContent, /小米 渠道服网页登录/);
  });

  await withDom('https://web.sanguosha.com/220/h5_2/index_210000.php?account=official_user', () => {
    const store = makeStore();
    assert.equal(installChannelLogin(store), 'ignored');
  });
});

test('Login page mounts single dock host and ignores non-login pages', async () => {
  await withDom('https://web.sanguosha.com/login/index.html', async dom => {
    const store = makeStore({
      'sgs-ol-xiaomi-lab-accounts-v1': JSON.stringify([
        { channel: 'xiaomi', uuid: '10001', st: 'st-demo', label: '小米主号', lastUsedAt: 10 },
      ]),
    });
    assert.equal(installChannelLogin(store), 'login');
    assert.equal(installChannelLogin(store), 'login');
    await flushMessages();
    const hosts = dom.window.document.querySelectorAll('#sgs-ol-channel-dock-host');
    assert.equal(hosts.length, 1);
  });

  await withDom('http://127.0.0.1:17321/dev/index.html', dom => {
    const store = makeStore();
    assert.equal(installChannelLogin(store), 'ignored');
    assert.equal(dom.window.document.getElementById('sgs-ol-channel-dock-host'), null);
  });
});

test('Reload on game page auto-restores valid saved channel session and prevents loop', async () => {
  await withDom('https://web.sanguosha.com/220/h5_2/index_210000.php?account=oppo_20002&sign=OLD_SIGN', async dom => {
    const store = makeStore({
      'sgs-ol-xiaomi-lab-accounts-v1': JSON.stringify([
        { channel: 'oppo', ssoid: '20002', nickName: '欢太玩家', lastUsedAt: 10 },
      ]),
    });
    let navigatedUrl = '';
    const gmRequest = opts => {
      assert.match(opts.url, /ol-sdk-login\.sanguosha\.com\/oppo\/app\/login/);
      setTimeout(() => {
        opts.onload?.({
          status: 200,
          responseText: 'account=oppo_20002&sign=FRESH_SIGN_999&client=210000',
        });
      }, 5);
      return { abort() {} };
    };
    const state = installChannelLogin({
      ...store,
      gmRequest,
      navigationType: 'reload',
      navigate: url => { navigatedUrl = url; },
    });
    assert.equal(state, 'reentering');
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.match(navigatedUrl, /account=oppo_20002/);
    assert.match(navigatedUrl, /sign=FRESH_SIGN_999/);
    const fresh = JSON.parse(dom.window.sessionStorage.getItem('sgs-ol-channel-reentry-fresh-v1'));
    assert.equal(fresh.account, 'oppo_20002');
    assert.equal(fresh.sign, 'FRESH_SIGN_999');
  });

  // Fresh marker must break any reload loop on the newly restored page
  await withDom('https://web.sanguosha.com/220/h5_2/index_210000.php?account=oppo_20002&sign=FRESH_SIGN_999', async dom => {
    dom.window.sessionStorage.setItem('sgs-ol-channel-reentry-fresh-v1', JSON.stringify({
      account: 'oppo_20002',
      sign: 'FRESH_SIGN_999',
      at: Date.now(),
    }));
    const store = makeStore({
      'sgs-ol-xiaomi-lab-accounts-v1': JSON.stringify([
        { channel: 'oppo', ssoid: '20002', nickName: '欢太玩家', lastUsedAt: 10 },
      ]),
    });
    const state = installChannelLogin({
      ...store,
      navigationType: 'reload',
      gmRequest: () => { throw new Error('Should not re-request when fresh guard is set'); },
    });
    assert.equal(state, 'game-guard');
    assert.equal(dom.window.sessionStorage.getItem('sgs-ol-channel-reentry-fresh-v1'), null);
  });
});

test('Reload with expired saved session removes account and shows login prompt', async () => {
  await withDom('https://web.sanguosha.com/220/h5_2/index_210000.php?account=oppo_20002&sign=OLD_SIGN', async dom => {
    const store = makeStore({
      'sgs-ol-xiaomi-lab-accounts-v1': JSON.stringify([
        { channel: 'oppo', ssoid: '20002', nickName: '欢太玩家', lastUsedAt: 10 },
      ]),
    });
    const gmRequest = opts => {
      setTimeout(() => {
        opts.onload?.({
          status: 200,
          responseText: JSON.stringify({ code: 1001, msg: '登录票据已失效' }),
        });
      }, 5);
      return { abort() {} };
    };
    const state = installChannelLogin({
      ...store,
      gmRequest,
      navigationType: 'reload',
      navigate: () => { throw new Error('Must not navigate when expired'); },
    });
    assert.equal(state, 'reentering');
    await new Promise(resolve => setTimeout(resolve, 40));
    const remaining = JSON.parse(store.map.get('sgs-ol-xiaomi-lab-accounts-v1') || '[]');
    assert.equal(remaining.length, 0);
    const bar = dom.window.document.getElementById('sgs-ol-channel-reentry-bar');
    assert.ok(bar);
    assert.match(bar.textContent, /授权已失效/);
    assert.match(bar.textContent, /前往登录页/);
  });
});

test('Reload skips auto-reentry when disabled or for vivo channel', async () => {
  await withDom('https://web.sanguosha.com/220/h5_2/index_210000.php?account=oppo_20002&sign=OLD_SIGN', dom => {
    dom.window.localStorage.setItem('sgstoolbox:refreshReentryEnabled', 'false');
    const store = makeStore({
      'sgs-ol-xiaomi-lab-accounts-v1': JSON.stringify([
        { channel: 'oppo', ssoid: '20002', nickName: '欢太玩家', lastUsedAt: 10 },
      ]),
    });
    const state = installChannelLogin({ ...store, navigationType: 'reload' });
    assert.equal(state, 'game-guard');
  });

  await withDom('https://web.sanguosha.com/220/h5_2/index_210000.php?account=vivo_sub1&sign=OLD_SIGN', () => {
    const store = makeStore();
    const state = installChannelLogin({ ...store, navigationType: 'reload' });
    assert.equal(state, 'game-guard');
  });
});
