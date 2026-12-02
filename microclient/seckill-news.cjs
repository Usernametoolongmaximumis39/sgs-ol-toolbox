'use strict';

const { parse } = require('parse5');
const { createHash } = require('crypto');

const origin = 'https://www.sanguosha.com';
const newsPath = /^\/news\/(\d{4})(\d{2})(\d{2})_\d{4}_\d{4}$/;
const chinaOffset = 8 * 3600000;
const hours = new Set([0, 8, 12, 19]);
const currencyIds = { 通用元宝: 1, 元宝: 2, 银两: 3 };
const normalize = text => String(text).normalize('NFKC').trim();
const compact = text => normalize(text).replace(/\s+/g, '');
const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
const textOf = node => node.value ?? (node.childNodes || []).map(textOf).join('');
function* elements(node, tag) {
  for (const child of node.childNodes || []) {
    if (child.tagName === tag) yield child;
    yield* elements(child, tag);
  }
}

function newsLinks(html, now = Date.now()) {
  const list = [...elements(parse(html), 'ul')].find(node => attr(node, 'class')?.split(/\s+/).includes('content-list'));
  if (!list) throw new Error('未识别到官网资讯列表');
  const links = [...elements(list, 'a')].map(node => attr(node, 'href')).filter(href => newsPath.test(href || ''));
  if (!links.length) throw new Error('官网资讯列表暂时为空');
  return [...new Set(links)].filter(href => {
    const [, year, month, day] = newsPath.exec(href);
    return now - (Date.UTC(+year, +month - 1, +day) - chinaOffset) <= 35 * 86400000;
  });
}

function dateRange(value, published) {
  const match = /^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日(\d{1,2}):(\d{2})(?::00)?[-–—~至]+(\d{1,2}):(\d{2})(?::00)?$/.exec(compact(value));
  if (!match) return null;
  const [, explicit, monthText, dayText, hourText, minuteText, endHourText, endMinuteText] = match;
  const month = Number(monthText), day = Number(dayText), hour = Number(hourText), minute = Number(minuteText);
  const endHour = Number(endHourText), endMinute = Number(endMinuteText);
  if (!hours.has(hour) || minute || month < 1 || month > 12 || day < 1 || endHour > 24 || endMinute > 59 || (endHour === 24 && endMinute)) return null;
  const dayInYear = year => Date.UTC(year, month - 1, day);
  // Article URLs carry the publication year. Choose the nearest date across New Year.
  const year = explicit ? Number(explicit) : [published.year, published.year - 1, published.year + 1]
    .sort((a, b) => Math.abs(dayInYear(a) - published.day) - Math.abs(dayInYear(b) - published.day))[0];
  const date = dayInYear(year);
  if (new Date(date).getUTCMonth() !== month - 1) return null;
  const startsAt = date + hour * 3600000 - chinaOffset;
  const endsAt = date + endHour * 3600000 + endMinute * 60000 - chinaOffset;
  return endsAt > startsAt ? { startsAt, endsAt } : null;
}

function readAnnouncement(html, href) {
  const source = newsPath.exec(href);
  if (!source) return [];
  const [, yearText, month, day] = source;
  const year = Number(yearText);
  const published = { year, day: Date.UTC(year, Number(month) - 1, Number(day)) };
  const result = new Map();
  for (const table of elements(parse(html), 'table')) {
    const rows = [...elements(table, 'tr')];
    const cellsOf = row => (row.childNodes || []).filter(cell => ['td', 'th'].includes(cell.tagName));
    const header = rows[0] && cellsOf(rows[0]).map(cell => compact(textOf(cell)));
    if (header?.length !== 4 || header[0] !== '活动日期' || !['秒杀武将', '道具', '秒杀道具'].includes(header[1]) || header[2] !== '价格' || header[3] !== '库存') continue;
    let range, remaining = 0;
    for (const row of rows.slice(1)) {
      const cells = cellsOf(row);
      if (cells.length === 4) {
        const time = cells.shift();
        range = dateRange(textOf(time), published);
        remaining = Math.min(50, Number(attr(time, 'rowspan')) || 1);
      }
      if (remaining <= 0) continue;
      remaining--;
      if (!range || cells.length !== 3) continue;
      const [item, cost, stock] = cells.map(cell => normalize(textOf(cell)));
      const price = /^(\d{1,3}(?:,\d{3})+|\d+)\s*(通用元宝|元宝|银两)$/.exec(cost);
      if (!price || !/^\d[\d,]*$/.test(stock)) continue;
      const amount = /^(.*?)\s*[*×xX]\s*(\d+)$/.exec(item);
      const name = (amount ? amount[1] : item).trim(), count = amount ? Number(amount[2]) : 1;
      const value = Number(price[1].replace(/,/g, ''));
      if (!name || name.length > 64 || !Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(value) || value < 1) continue;
      const target = { name, count, price: value, currency: currencyIds[price[2]] };
      const id = createHash('sha256').update(`${range.startsAt}|${compact(name)}|${count}|${value}|${target.currency}`).digest('hex').slice(0, 24);
      result.set(id, { ...range, id, target, source: origin + href });
    }
  }
  return [...result.values()];
}

async function fetchNews(download, now) {
  const indexes = await Promise.allSettled(['/news', '/news/activity'].map(path => download(origin + path).then(html => newsLinks(html, now))));
  const links = [...new Set(indexes.flatMap(result => result.status === 'fulfilled' ? result.value : []))].slice(0, 24);
  if (indexes.every(result => result.status === 'rejected')) throw new Error('无法读取三国杀官网资讯，请稍后刷新。');
  const goods = new Map();
  let partial = indexes.some(result => result.status === 'rejected');
  for (let i = 0; i < links.length; i += 4) {
    const articles = await Promise.allSettled(links.slice(i, i + 4).map(path => download(origin + path).then(html => readAnnouncement(html, path))));
    for (const result of articles) {
      if (result.status === 'rejected') partial = true;
      else for (const item of result.value) if (item.startsAt > now && !goods.has(item.id)) goods.set(item.id, item);
    }
  }
  return { items: [...goods.values()].sort((a, b) => a.startsAt - b.startsAt), partial };
}

module.exports = { fetchNews, readAnnouncement };
