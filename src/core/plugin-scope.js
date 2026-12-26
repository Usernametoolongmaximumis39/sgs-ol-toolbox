import { ResourceScope } from './resources.js';

const MAX_DELAY = 0x7fffffff;
// Browsers share a numeric ID pool between timeouts and intervals. A legacy
// plugin can call native clearTimeout(id) before the next activation starts.
// Only the newest managed registration can still cancel a reused number.
const owners = new Map();
const reference = callback => typeof WeakRef === 'function' ? new WeakRef(callback) : null;

// Each activation gets its own budget and cancellation list. Core timers and
// timers registered by other plugins remain independent.
export class PluginScope extends ResourceScope {
  constructor({ refused, failed, now = () => performance.now() }) {
    super();
    this.refused = refused;
    this.failed = failed;
    this.now = now;
    this.buckets = new Map();
    this.timers = new Map();
    this.repeating = 0;
    this.nesting = 0;
    this.paused = new WeakSet();
  }

  allow(kind, capacity) {
    const at = this.now();
    const bucket = this.buckets.get(kind) || { at, tokens: capacity };
    bucket.tokens = Math.min(capacity, bucket.tokens + Math.max(0, at - bucket.at) * capacity / 1000);
    bucket.at = at;
    this.buckets.set(kind, bucket);
    if (bucket.tokens < 1) {
      this.refused(kind + '创建过快，已拒绝本次安排。每秒最多补充 ' + capacity + ' 次。');
      return false;
    }
    bucket.tokens--;
    return true;
  }

  // An elapsed delay says nothing about a throttled background tab. Only a
  // collected callback proves that a native timer is no longer pending. A
  // host without WeakRef keeps the record until normal release or disposal.
  prune(atLimit) {
    if (!atLimit && (this.timers.size < 32 || this.timers.size % 32)) return;
    for (const record of this.timers.values()) {
      if (record.ref && !record.ref.deref()) record.release();
    }
  }

  track(id, repeat, ref) {
    const record = { ref, fired: false };
    const numeric = typeof id === 'number';
    if (numeric) {
      const previous = owners.get(id);
      owners.set(id, record);
      previous?.release();
    }
    if (repeat) this.repeating++;
    this.timers.set(id, record);
    record.release = this.add(() => {
      if (this.timers.get(id) !== record) return;
      this.timers.delete(id);
      if (repeat) this.repeating--;
      if (numeric) {
        if (owners.get(id) !== record) return;
        owners.delete(id);
      }
      if (record.fired || (ref && !ref.deref())) return;
      if (repeat) clearInterval(id);
      else clearTimeout(id);
    });
    return record;
  }
  cancelTimer(id) { this.timers.get(id)?.release(); }

  timeout(fn, ms = 0) {
    if (this.closed) return;
    if (typeof fn !== 'function' || !Number.isFinite(ms) || ms > MAX_DELAY) {
      this.refused('延时任务的回调或等待时间无效。');
      return;
    }
    this.prune(this.timers.size - this.repeating >= 256);
    if (this.timers.size - this.repeating >= 256) {
      this.refused('待执行延时任务已达 256 个，新增任务已取消。');
      return;
    }
    if (ms < 16 ? !this.allow('短延时任务', 48) : !this.allow('延时任务', 128)) return;
    const tick = () => {
      if (this.closed || this.timers.get(id) !== record) return;
      record.fired = true;
      record.release();
      this.run(fn);
    };
    const id = setTimeout(tick, Math.max(0, ms));
    const record = this.track(id, false, reference(tick));
    return id;
  }

  interval(fn, ms) {
    if (this.closed) return;
    if (typeof fn !== 'function') {
      this.refused('定时检查缺少可执行的回调。');
      return;
    }
    if (!Number.isFinite(ms) || ms < 16 || ms > MAX_DELAY) {
      this.refused(Number.isFinite(ms) && ms >= 0 && ms < 16
        ? '已拒绝每 ' + ms + ' 毫秒一次的定时检查，间隔至少需要 16 毫秒。'
        : '定时检查的间隔无效或超出平台范围，已取消本次安排。');
      return;
    }
    this.prune(this.repeating >= 64);
    if (this.repeating >= 64) {
      this.refused('定时检查已达 64 个，新增检查已取消。');
      return;
    }
    if (!this.allow('定时检查', 32)) return;

    let pending = false, slow = 0;
    const current = () => !this.closed && this.timers.get(id) === record;
    const fail = error => {
      if (!current()) return;
      record.release();
      this.failed(error, '定时检查');
    };
    const tick = () => {
      if (!current() || pending) return;
      const started = this.now();
      try {
        const work = fn();
        if (typeof work?.then === 'function') {
          pending = true;
          Promise.resolve(work).then(() => { pending = false; }, fail);
        }
      } catch (error) {
        fail(error);
        return;
      }
      // Only synchronous time blocks the game. A slow network request is
      // already covered by the pending check and must not pause a plugin.
      slow = this.now() - started > Math.max(80, ms) ? slow + 1 : 0;
      if (slow >= 3 && current()) {
        record.release();
        this.refused('定时检查连续三次超时，已暂停该项检查。');
      }
    };
    const id = setInterval(tick, ms);
    const record = this.track(id, true, reference(tick));
    return id;
  }

  run(fn, ...args) {
    if (this.closed || this.paused.has(fn)) return;
    if (this.nesting >= 8) {
      this.refused('同一插件的回调嵌套超过 8 层，已中止这次递归。');
      return;
    }
    this.nesting++;
    try {
      const result = fn(...args);
      if (typeof result?.then === 'function') Promise.resolve(result).catch(error => this.callbackError(fn, error));
    } catch (error) {
      this.callbackError(fn, error);
    } finally {
      this.nesting--;
    }
  }

  callbackError(fn, error) {
    if (this.closed || this.paused.has(fn)) return;
    if (typeof fn === 'function') this.paused.add(fn);
    this.failed(error, '延时或牌局回调');
  }
}
