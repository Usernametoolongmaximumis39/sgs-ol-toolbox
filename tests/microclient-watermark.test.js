import test from 'node:test';
import assert from 'node:assert/strict';
import { GRID, REPEATS, TEXELS, packWatermark, watermarkPattern, texturePixels } from '../src/core/microclient-watermark-code.js';
import { createMicroclientWatermark } from '../src/core/microclient-watermark.js';

const base = { coreVersion: '0.6.475', scriptStatus: 'clear' };

test('B wire format carries only version and observation status with CRC32', () => {
  // Independently computed with CRC-32/ISO-HDLC on B1 61 DB.
  assert.equal(Buffer.from(packWatermark(base)).toString('hex'), 'b161db563a1c8f');
  for (const scriptStatus of ['incomplete', 'clear', 'unknown']) {
    const fields = { ...base, scriptStatus };
    assert.deepEqual(packWatermark(fields), packWatermark({
      ...fields, userCode: '4294967295', edition: 'max', timestamp: 1, runtimeVersion: '8.1.0',
    }));
    assert.deepEqual(watermarkPattern(fields), watermarkPattern({ ...fields, userCode: '0000000001' }));
  }
  assert.equal(packWatermark({ coreVersion: '2.10.4095', scriptStatus: 'unknown' })[0], 0xba);
  assert.equal(packWatermark({ ...base, scriptStatus: 'invalid' })[0], 0xb0);
  for (const coreVersion of ['0.6.4096','4.0.0','3.15.4095','v0.6.1',null]) {
    assert.deepEqual([...packWatermark({ ...base, coreVersion }).slice(0,3)], [0xbd,255,255]);
  }
});

test('every Walsh field is balanced, bounded and changes with either retained field', () => {
  const field = watermarkPattern(base);
  for (const coreVersion of ['0.0.0','1.1.1','0.6.475','0.15.4095','3.1.998']) {
    for (const scriptStatus of ['incomplete','clear','unknown']) {
      const next = watermarkPattern({ coreVersion, scriptStatus });
      assert.equal(next.length, GRID * GRID);
      assert.equal(next.reduce((sum,n) => sum+n, 0), 0);
      if (coreVersion !== base.coreVersion || scriptStatus !== base.scriptStatus) assert.notDeepEqual(next, field);
    }
  }
  const pixels = texturePixels(field), blue = new Set();
  assert.equal(pixels.length, (GRID*TEXELS)**2 * 4);
  for (let i=0; i<pixels.length; i+=4) {
    assert.ok(pixels[i] <= 1); assert.equal(pixels[i+1], 0);
    assert.ok(pixels[i+2] <= 3); assert.equal(pixels[i+3], 255);
    blue.add(pixels[i+2]);
  }
  assert.deepEqual([...blue].sort(), [0,1,2,3]);
});

test('a valid canvas activates polling and both draw paths independently of login', t => {
  const listeners = {}, timers = {}, disposers = [];
  let gameCanvas = null, host, count = 0, requestCount = 0, request, now = 10000;
  t.mock.method(Date, 'now', () => now);
  const doc = {
    body: { append(el) { host = el; el.isConnected = true; } },
    createElement(tag) {
      if (tag === 'div') return { style:{}, setAttribute(){}, remove(){this.isConnected=false;} };
      const index = ++count;
      return { index, toDataURL: () => 'data:tile'+index, getContext: () => ({
        createImageData: (w,h) => ({data:new Uint8ClampedArray(w*h*4)}), putImageData(){},
      }) };
    },
    getElementById: () => gameCanvas,
  };
  const win = { document:doc, CSS:{supports:()=>true}, location:{origin:'https://fixture.invalid'},
    crypto:{ getRandomValues: values => values.fill(requestCount+1) },
    postMessage(data){ request = data; requestCount++; },
  };
  const scope = {
    listen(_target,event,fn){listeners[event]=fn;}, interval(fn,ms){timers[ms]=fn;}, add(fn){disposers.push(fn);},
  };
  const prepare = createMicroclientWatermark({ window:win, scope, coreVersion:base.coreVersion,
    getAccount(){throw Error('account read');}, get edition(){throw Error('edition read');} });
  assert.equal(count,0); assert.equal(requestCount,0); assert.equal(prepare(),null);
  gameCanvas = {width:1280,height:694,getBoundingClientRect:()=>({left:0,top:0,width:1280,height:694})};
  timers[500](); timers[2000]();
  assert.equal(requestCount,1); assert.equal(host.style.pointerEvents,'none'); assert.equal(host.style.mixBlendMode,'difference');
  assert.equal(host.style.backgroundSize,(1280/REPEATS)+'px '+(1280/REPEATS)+'px');
  const respond = (id,status) => listeners.message({source:win,origin:win.location.origin,data:{
    type:'sgs-toolbox-watermark-status-result',id,result:{scriptStatus:status},
  }});
  const oldRequest = request.id;
  timers[2000]();
  respond(oldRequest,'unknown'); timers[500](); assert.equal(count,1);
  respond(request.id,'clear'); timers[500](); assert.equal(count,2);
  const stamp = prepare(); timers[500](); prepare(); assert.equal(count,2);
  now += 6001; timers[500](); assert.equal(count,3);
  const ctx = {save(){},restore(){},createPattern(tex){this.texture=tex.index;return {setTransform:m=>{this.scale=m.a;}};},fillRect(){}};
  stamp({width:1280,height:694},ctx);
  assert.equal(ctx.texture,2); assert.equal(ctx.scale,1280/(REPEATS*GRID*TEXELS));
  assert.equal(ctx.globalCompositeOperation,'difference');
  gameCanvas = null; timers[500](); timers[2000](); assert.equal(requestCount,2);
  assert.equal(host.style.display,'none'); assert.equal(prepare(),null);
  disposers.forEach(fn=>fn()); assert.equal(host.isConnected,false);
});
