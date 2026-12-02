import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import news from '../microclient/seckill-news.cjs';
import scheduler from '../microclient/seckill-schedule.cjs';

const href = '/news/20261117_1218_3314';
const article = readFileSync(new URL('./fixtures/seckill-announcement.html', import.meta.url), 'utf8');
const index = `<ul class="content-list"><li><a href="${href}">小雪活动</a></li></ul>`;
const opens = Date.parse('2026-11-21T08:00:00+08:00');
const download = async url => url.endsWith(href) ? article : index;

test('official Snow Day fixture handles merged times and supported China-time openings', () => {
  const items = news.readAnnouncement(article + article, href);
  assert.equal(items.length, 7);
  assert.deepEqual(items.filter(item => item.startsAt === opens).map(item => item.target), [
    { name: '马承', count: 1, price: 6666, currency: 2 },
    { name: '祈福灯', count: 10, price: 6666, currency: 2 },
    { name: '毛笔', count: 3, price: 288, currency: 2 },
    { name: '皮肤包', count: 3, price: 3600, currency: 3 },
  ]);
  const shifted = news.readAnnouncement(article.replaceAll('11月21日', '1月1日'), '/news/20261229_0501_1945');
  assert.equal(shifted[0].startsAt, Date.parse('2027-01-01T00:00:00+08:00'));
});

test('each saved account gets its own run and durable outcome, with no late replay', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'microclient-seckill-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const accounts = [{ channelId: 1, accountId: 'a'.repeat(24), accountLabel: '甲' }, { channelId: 3, accountId: 'b'.repeat(24), accountLabel: '乙' }];
  let now = opens - 5000;
  const runs = [];
  const options = { directory, download, now: () => now, notify() {}, accountList: async () => accounts,
    async run(group, { record }) {
      runs.push(group);
      const task = group[0];
      const result = task.channelId === 1 ? { status: 'success', detail: '购买确认' } : { status: 'login-failed', detail: '登录失败' };
      record(task.id, result);
      return { [task.id]: result };
    }
  };
  const schedule = scheduler.createSchedule(options);
  const { items } = await schedule.handle({ action: 'seckill:refresh' });
  const selected = accounts.map(account => `${account.channelId}:${account.accountId}`);
  const add = item => schedule.handle({ action: 'seckill:add', itemId: item.id, accounts: selected });
  const current = items.find(item => item.target.name === '祈福灯');
  const future = items.find(item => item.target.name === '界高顺');
  await add(current);
  await assert.rejects(add(current), /已有.*预约/);
  const { tasks } = await add(future);
  const cancellation = tasks.find(task => task.target.name === '界高顺' && task.channelId === 1);
  await schedule.handle({ action: 'seckill:cancel', id: cancellation.id });
  schedule.tick();
  assert.equal(runs.length, 0);
  now = opens;
  schedule.tick();
  await Promise.resolve();
  assert.deepEqual(runs.map(group => group[0].channelId), [1, 3]);
  now = future.startsAt + 91000;
  const restarted = scheduler.createSchedule(options);
  restarted.tick();
  const status = await restarted.handle({ action: 'seckill:list' });
  assert.deepEqual(status.tasks.map(task => task.status).sort(), ['cancelled', 'login-failed', 'missed', 'success']);
  assert.equal(runs.length, 2);
});
