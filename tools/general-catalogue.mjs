import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const source = 'https://www.sanguosha.com/hero';
const heroRoute = /^https:\/\/(?:www\.)?sanguosha\.com\/hero\/(\d+)$/;
const artworkRoute = /^https:\/\/web\.sanguosha\.com\/{1,2}220\/miniGame\/release\/laya2\/res\/runtime\/m\/general\/big\/static\/\d+\.png$/;
const artworkBase = 'https://web.sanguosha.com//220/miniGame/release/laya2/res/runtime/m/general/big/static/';
const day = 24 * 60 * 60 * 1000;
const maxPageBytes = 8 * 1024 * 1024;

const positiveId = id => Number.isSafeInteger(id) && id > 0;
const nameKey = name => name.normalize('NFKC').replace(/\s+/gu, '').toLowerCase();

// The publisher supplies the full, ambiguity-preserving name index. Older
// snapshots only contain aliases and ownership, so reconstruct it once there.
function nameIndex(records, lookup, skin) {
  const result = new Map();
  if (lookup !== undefined) {
    if (!lookup || Array.isArray(lookup) || typeof lookup !== 'object') throw new Error('图鉴名称索引无效');
    for (const [key, ids] of Object.entries(lookup)) {
      if (!key || !Array.isArray(ids) || !ids.length || ids.some(id => !records.has(id))) throw new Error('图鉴名称引用无效');
      result.set(key, new Set(ids));
    }
    for (const row of records.values()) {
      if (!result.get(nameKey(row.name))?.has(row.id)) throw new Error('图鉴名称索引缺失');
    }
  } else {
    for (const row of records.values()) {
      const aliases = [row.name, ...row.aliases];
      if (skin) {
        const title = row.name.split('*')[0].trim(), owners = row.generalNames ?? [];
        aliases.push(title);
        if (!row.name.includes('*') && owners.length) aliases.push(title + '*' + owners.join('、'));
        for (const owner of owners) aliases.push(title + '*' + owner, owner + '的' + title);
      }
      for (const name of aliases) {
        const key = nameKey(name);
        if (key && !result.has(key)) result.set(key, new Set());
        result.get(key)?.add(row.id);
      }
    }
  }
  return name => Array.from(result.get(nameKey(name)) ?? [], id => records.get(id));
}

export function parseOlCatalogue(data) {
  if (data?.schema !== 1 || !Number.isFinite(Date.parse(data.builtAt))
    || !/^https:\/\/web\.sanguosha\.com\/[^?#]*\/res\/config\/Config_w\.sgs(?:\?[^#]*)?$/.test(data.configUrl)
    || !Array.isArray(data.generals) || !Array.isArray(data.skins)
    || !data.generalCount || data.generalCount !== data.generals.length
    || !data.skinCount || data.skinCount !== data.skins.length) throw new Error('OL 图鉴不完整或来源无效');
  const generals = new Map(), skins = new Map();
  for (const [rows, records] of [[data.generals, generals], [data.skins, skins]]) {
    for (const row of rows) {
      if (!positiveId(row?.id) || records.has(row.id) || typeof row.name !== 'string' || !row.name.trim()
        || !Array.isArray(row.aliases) || row.aliases.some(alias => typeof alias !== 'string')) throw new Error('图鉴条目无效');
      if (records === generals) {
        if (row.name.length > 60 || /[\x00-\x1f\x7f<>]/.test(row.name)
          || (row.portraitId != null && !positiveId(row.portraitId))) throw new Error('图鉴武将无效');
        // portraitId already identifies a resource, including shared artwork.
        const url = row.portraitId ? artworkBase + row.portraitId + '.png' : null;
        records.set(row.id, { ...row, portraitUrl: url, avatarUrl: url?.replace('/big/static/', '/skinShop/') ?? null });
      } else records.set(row.id, row);
    }
  }
  function references(ids, records) {
    if (!Array.isArray(ids) || ids.some(id => !records.has(id))) throw new Error('图鉴归属引用无效');
    return ids.map(id => records.get(id));
  }
  for (const row of generals.values()) {
    references(row.skinParentIds ?? [], generals);
    for (const skin of references(row.skinIds, skins)) {
      if (!skin.generalIds?.includes(row.id)) throw new Error('图鉴皮肤归属不一致');
    }
  }
  for (const row of skins.values()) {
    for (const owner of references(row.generalIds, generals)) {
      if (!owner.skinIds.includes(row.id)) throw new Error('图鉴武将归属不一致');
    }
  }
  return {
    resourceVersion: data.resourceVersion, generalCount: generals.size, skinCount: skins.size,
    get: id => generals.get(id),
    getSkin: id => skins.get(id),
    findGenerals: nameIndex(generals, data.lookup?.general, false),
    findSkins: nameIndex(skins, data.lookup?.skin, true),
    ownersOf: id => (skins.get(id)?.generalIds ?? []).map(owner => generals.get(owner)),
    skinsFor(id, { borrowed = false } = {}) {
      const row = generals.get(id);
      if (!row) return [];
      // Borrowing is directed and one hop only. It never adds an owner.
      const ids = new Set(row.skinIds);
      if (borrowed) for (const parent of row.skinParentIds ?? []) {
        for (const skin of generals.get(parent).skinIds) ids.add(skin);
      }
      return Array.from(ids, skin => skins.get(skin));
    },
  };
}

// One reader per process. Only swap the complete index after validation.
export async function openOlCatalogue(file, { interval = 30000, onError = console.warn } = {}) {
  let active, signature, failure, pending;
  async function refresh() {
    try {
      const { ino, size, mtimeMs } = await stat(file);
      const next = [ino, size, mtimeMs].join('/');
      if (next === signature) return;
      if (!size || size > 32 * 1024 * 1024) throw new Error('图鉴文件大小无效');
      const parsed = parseOlCatalogue(JSON.parse(await readFile(file, 'utf8')));
      if (active && (parsed.generalCount < active.generalCount * .8 || parsed.skinCount < active.skinCount * .8)) {
        throw new Error('图鉴条目大幅缺失');
      }
      active = parsed;
      signature = next;
      failure = null;
    } catch (error) {
      if (failure !== error.message) onError('读取 OL 图鉴失败 · ' + error.message);
      failure = error.message;
    }
  }
  function reload() {
    return pending ??= refresh().finally(() => { pending = undefined; });
  }
  await reload();
  const timer = setInterval(reload, interval).unref();
  return {
    get resourceVersion() { return active?.resourceVersion; },
    get generalCount() { return active?.generalCount ?? 0; },
    get skinCount() { return active?.skinCount ?? 0; },
    get: id => active?.get(id),
    getSkin: id => active?.getSkin(id),
    findGenerals: name => active?.findGenerals(name) ?? [],
    findSkins: name => active?.findSkins(name) ?? [],
    ownersOf: id => active?.ownersOf(id) ?? [],
    skinsFor: (id, options) => active?.skinsFor(id, options) ?? [],
    reload,
    stop() { clearInterval(timer); return pending; },
  };
}

export const olCatalogue = process.env.SGS_OL_CATALOGUE ? await openOlCatalogue(process.env.SGS_OL_CATALOGUE) : null;

function general(id, name, portraitUrl) {
  if (!Number.isSafeInteger(id) || id <= 0 || typeof name !== 'string' || !name.trim() || name.length > 60
    || typeof portraitUrl !== 'string' || !artworkRoute.test(portraitUrl)) throw new Error('武将目录条目无效');
  return { id, name: name.trim(), portraitUrl, avatarUrl: portraitUrl.replace('/general/big/static/', '/general/skinShop/') };
}

export function parseGeneralCatalogue(html) {
  for (const [, content] of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const list = JSON.parse(content);
    if (list?.['@type'] !== 'ItemList' || !Array.isArray(list.itemListElement)) continue;
    const rows = list.itemListElement;
    if (!rows.length || rows.length !== list.numberOfItems) throw new Error('武将目录条数不完整');
    const entries = new Map(rows.map(row => {
      const id = Number(heroRoute.exec(row?.url)?.[1]);
      return [id, general(id, row?.item?.name, row?.item?.image)];
    }));
    if (entries.size !== rows.length) throw new Error('武将目录 ID 重复');
    return entries;
  }
  throw new Error('官网未返回武将目录');
}

async function readCataloguePage(fetcher, signal) {
  const response = await fetcher(source, { signal, redirect: 'error', credentials: 'omit', cache: 'no-cache' });
  if (!response.ok) throw new Error(`官网返回 HTTP ${response.status}`);
  if (!response.body || Number(response.headers.get('content-length')) > maxPageBytes) {
    await response.body?.cancel();
    throw new Error('武将目录响应为空或过大');
  }
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const text = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    if (length > maxPageBytes) throw new Error('武将目录响应过大');
    text.push(decoder.decode(chunk, { stream: true }));
  }
  text.push(decoder.decode());
  return parseGeneralCatalogue(text.join(''));
}

export async function openGeneralCatalogue(file, { fetcher = fetch, interval = day, onError = console.warn } = {}) {
  // These recorded IDs are absent from the web directory. The official client character table confirms their avatar IDs.
  let entries = new Map([[708, '界孙鲁班'], [766, '界关平']]
    .map(([id, name]) => [id, general(id, name, `${artworkBase}${id * 100}.png`)]));
  let timer, inFlight;
  const lifetime = new AbortController();
  try {
    const saved = JSON.parse(await readFile(file, 'utf8'));
    if (saved.schemaVersion !== 1 || !Array.isArray(saved.generals)) throw new Error('武将索引格式无效');
    entries = new Map([...entries, ...saved.generals.map(({ id, name, portraitUrl }) => [id, general(id, name, portraitUrl)])]);
  } catch (error) {
    if (error.code !== 'ENOENT') onError(`读取武将索引失败 · ${error.message}`);
  }

  async function refresh() {
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(20000)]);
      const incoming = await readCataloguePage(fetcher, signal);
      const next = new Map([...entries, ...incoming]);
      signal.throwIfAborted();
      await mkdir(dirname(file), { recursive: true });
      await writeFile(temporary, JSON.stringify({ schemaVersion: 1, updatedAt: Date.now(), generals: [...next.values()] }));
      signal.throwIfAborted();
      await rename(temporary, file);
      entries = next;
    } catch (error) {
      await unlink(temporary).catch(() => {});
      if (!lifetime.signal.aborted) onError(`刷新武将索引失败 · ${error.message}`);
    }
  }

  function tick() {
    inFlight ??= refresh().finally(() => { inFlight = undefined; });
    return inFlight;
  }

  return {
    get: id => entries.get(id),
    start() {
      if (timer || lifetime.signal.aborted) return;
      void tick();
      timer = setInterval(tick, interval).unref();
    },
    stop() {
      clearInterval(timer);
      lifetime.abort();
      return inFlight;
    },
  };
}
