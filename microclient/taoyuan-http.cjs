'use strict';

const https = require('https');
const api = 'https://api-xh.sanguosha.cn';
const oss = 'https://cf-resources.oss-cn-hangzhou.aliyuncs.com';
const signature = '/postings/postSignature?type=web';
const imageLimit = 5 * 1024 * 1024;
const reads = new Set([
  '/user/getAllOtherGameUser', '/user/otherGame/signInfo?gameId=11', '/user/gameRoleInfo?gameId=11',
  '/task/olTenTask/taskList?gameId=11', signature, '/card/shop/v2/channel/list', '/card/shop/logs?gameId=11&page=1',
]);
const positive = n => Number.isSafeInteger(n) && n > 0;
const id = n => positive(n) || (typeof n === 'string' && /^[1-9]\d{0,19}$/.test(n));
const fields = (value, count) => !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === count;
const imageUrl = url => typeof url === 'string' &&
  /^https:\/\/cf-resources\.(?:oss-cn-hangzhou\.aliyuncs\.com|sanguosha\.cn)\/(?:[\w-]+\/)+[a-f0-9]{32}\.(?:png|jpg)$/.test(url);
const replyImage = v => fields(v, 4) && positive(v.height) && positive(v.width) && positive(v.size) && v.size <= imageLimit && imageUrl(v.url);

function activityPost(v) {
  if (!fields(v, 14) || v.gameId !== 11 || v.labelId !== 1014 || ![null, 2].includes(v.creationType) ||
      typeof v.title !== 'string' || !v.title.trim() || v.title.length > 36 || /[\r\n]/.test(v.title) ||
      typeof v.content !== 'string' || v.content !== v.h5Content || typeof v.contentStruct !== 'string' ||
      typeof v.htmlContent !== 'string' || v.scheduledPost !== null || v.collectIds !== null ||
      ![v.audio, v.cailou].every(a => Array.isArray(a) && !a.length) ||
      !Array.isArray(v.image) || !v.image.every(file => fields(file, 3) && positive(file.id) && positive(file.localId) && imageUrl(file.url)) ||
      !Array.isArray(v.topicIds) || !v.topicIds.length ||
      !v.topicIds.every(t => fields(t, 2) && t.id === 0 && typeof t.name === 'string' && /^#[^#\s<>]{1,30} $/u.test(t.name))) return false;
  const nodes = JSON.parse(v.content);
  if (!Array.isArray(nodes) || nodes.length < 2 + v.image.length) return false;
  const paragraphs = nodes.slice(0, nodes.length - 1 - v.image.length);
  const lines = paragraphs.map(p => p?.children?.[0]?.text);
  if (!lines.every(line => typeof line === 'string') || !lines.join('').trim()) return false;
  const inline = [{ text: '' }];
  for (const { name } of v.topicIds) inline.push({ type: 'topic', data: { name }, children: [{ text: name }] }, { text: '' });
  const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return v.content === JSON.stringify([
    ...lines.map(text => ({ type: 'paragraph', children: [{ text }] })), { type: 'paragraph', children: inline },
    ...v.image.map(data => ({ type: 'image', data, children: [{ text: '[图片]' }] })),
  ]) && v.htmlContent === lines.map(line => '<p>' + escape(line) + '</p>').join('') + '<p>' +
    v.topicIds.map(t => '<span class="ui-editor-topic">' + escape(t.name) + '</span>').join('') + '</p>' +
    v.image.map(file => '<img src="' + file.url + '" alt="" />').join('') &&
    v.contentStruct === [...lines, v.topicIds.map(t => t.name).join(''), ...v.image.map(() => '[图片]')].join(' ');
}

// Mirror only the operations used by the bundled assistant. No URL or option
// supplied by a webpage can change the destination, headers or redirect policy.
function validPost(path, value) {
  if (path === '/postings/saveImage') return replyImage(value);
  if (path === '/postings/sendPost') return activityPost(value);
  if (path === '/user/userInfo') return fields(value, 0);
  if (path === '/task/sgxh-task/getReward') return fields(value, 1) && id(value.taskProgressId);
  if (value?.gameId !== 11 && value?.gameId !== '11') return false;
  switch (path) {
    case '/user/otherGame/sign': return fields(value, 1);
    case '/user/userReplyList':
      return fields(value, 6) && value.keywords === '' && positive(value.viewUserId) && positive(value.page) &&
        value.page <= 50 && positive(value.pageSize) && value.pageSize <= 50 && (value.lastId === -1 || id(value.lastId));
    case '/postings/list/v2':
      return fields(value, 5) && value.type === 1 && positive(value.page) && value.page <= 3 &&
        [10, 20].includes(value.pageSize) && [1055, 2022, 2023, 2026].includes(value.labelId);
    case '/postings/getPostInfo': return fields(value, 2) && id(value.postId);
    case '/postings/postLike': return fields(value, 3) && id(value.postId) && typeof value.like === 'boolean';
    case '/postings/v2/newCommentList':
      return fields(value, 7) && id(value.postId) && value.page === 1 && value.pageSize === 20 &&
        value.sort === 2 && value.onlyMaster === false && value.lastDataId === null;
    case '/postings/releaseReply':
      return id(value.postId) && value.replyCommenter === false && typeof value.content === 'string' && value.content.trim() &&
        (fields(value, 4) || (fields(value, 5) && Array.isArray(value.images) && value.images.length && value.images.every(replyImage)));
    case '/card/shop/buy':
      return fields(value, 3) && value.gameId === 11 && value.num === 1 && positive(value.goodId) && value.goodId <= 2147483647;
    default: return false;
  }
}

// Only accept the six-field form created by reply-image.js via Response(FormData).
function imageBody(data) {
  if (!fields(data, 2) || !(data.bytes instanceof ArrayBuffer) || data.bytes.byteLength > imageLimit + 65536 ||
      typeof data.contentType !== 'string') throw Error();
  const match = /^multipart\/form-data; boundary=([a-zA-Z0-9_-]{1,70})$/.exec(data.contentType);
  if (!match) throw Error();
  const body = Buffer.from(data.bytes);
  const boundary = '--' + match[1];
  const end = Buffer.from('\r\n' + boundary + '--');
  const stop = body.lastIndexOf(end);
  if (stop < 0 || !['', '\r\n'].includes(body.toString('latin1', stop + end.length))) throw Error();
  const marker = boundary + '\r\nContent-Disposition: form-data; name="';
  const fileAt = body.indexOf(marker + 'file"; filename="');
  const start = body.indexOf('\r\n\r\n', fileAt) + 4;
  if (fileAt < 0 || start <= fileAt || start > 65536 || stop <= start || stop - start > imageLimit) throw Error();
  const parts = body.toString('latin1', 0, start).split(marker);
  if (parts.length !== 7 || parts[0] || !['key', 'OSSAccessKeyId', 'policy', 'Signature', 'success_action_status']
    .every((name, i) => parts[i + 1].startsWith(name + '"\r\n\r\n') && /^[^\r\n]+"\r\n\r\n[^\r\n]+\r\n$/.test(parts[i + 1]))) throw Error();
  const file = /^file"; filename="([a-f0-9]{32}\.(png|jpg))"\r\nContent-Type: image\/(png|jpeg)\r\n\r\n$/.exec(parts[6]);
  if (!file || !/^key"\r\n\r\n(?:[\w-]+\/)+[a-f0-9]{32}\.(?:png|jpg)\r\n$/.test(parts[1]) ||
      !parts[1].endsWith('/' + file[1] + '\r\n') || !parts[5].endsWith('\r\n200\r\n') ||
      (file[2] === 'png' ? file[3] !== 'png' || body.toString('hex', start, start + 8) !== '89504e470d0a1a0a'
        : file[3] !== 'jpeg' || body.toString('hex', start, start + 3) !== 'ffd8ff') ||
      body.indexOf('\r\n' + boundary, start) !== stop) throw Error();
  return body;
}

function prepare({ method, url, headers = {}, data }, session) {
  if (!headers || typeof headers !== 'object' || Array.isArray(headers) || typeof url !== 'string' || url.length > 256) throw Error();
  if (url === oss || url === oss + '/') {
    if (session !== null || method !== 'POST' || Object.keys(headers).length) throw Error();
    const body = imageBody(data);
    return { body, timeout: 30000, limit: 65536, headers: { 'Content-Type': data.contentType, 'Content-Length': body.length } };
  }
  if (!url.startsWith(api + '/') || typeof session !== 'string' || !/^Bearer [!-~]{1,8192}$/.test(session)) throw Error();
  const path = url.slice(api.length);
  const fixed = {
    Accept: 'application/json, text/plain, */*', 'Content-Type': 'application/json;charset=UTF-8',
    Authorization: session, Origin: 'https://xh.sanguosha.cn',
    ...([signature, '/postings/saveImage', '/postings/sendPost'].includes(path) ? { 'App-System': 'pc', 'client-Id': '', 'app-version': '7.7.0', 'AppVersion-Code': '',
      Referer: 'https://xh.sanguosha.cn/creation/post?from=pc' } : {
      'App-System': 'Web', 'Channel-Key': 'xhpc', 'app-version': '8.0.0', Referer: 'https://xh.sanguosha.cn/',
    }),
  };
  if (Object.keys(headers).some(k => !Object.prototype.hasOwnProperty.call(fixed, k) || fixed[k] !== headers[k])) throw Error();
  let body;
  if (method === 'GET') {
    if (data !== undefined || (!reads.has(path) &&
        !/^\/card\/shop\/(?:list\?exchangeType=[13]|goodInfo\?goodId=[1-9]\d{0,9})&gameId=11$/.test(path))) throw Error();
  } else {
    if (method !== 'POST' || typeof data !== 'string' || Buffer.byteLength(data) > 256 * 1024) throw Error();
    const value = JSON.parse(data);
    if (!validPost(path, value)) throw Error();
    body = Buffer.from(JSON.stringify(value));
    fixed['Content-Length'] = body.length;
  }
  return { body, headers: fixed, timeout: 11000, limit: 4 * 1024 * 1024 };
}

function startRequest(input, session) {
  let cancel;
  const promise = new Promise((resolve, reject) => {
    let request, timer, done = false;
    const fail = cancel = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      reject(Error('桃园请求未完成'));
      request?.destroy();
    };
    try {
      const { body, headers, timeout, limit } = prepare(input, session);
      const { method, url } = input;
      timer = setTimeout(fail, timeout);
      request = https.request(url, { method, headers }, response => {
        const status = response.statusCode, declared = response.headers?.['content-length'];
        response.on('error', fail);
        response.on('aborted', fail);
        if (done || !Number.isInteger(status) || status < 200 || status >= 600 || (status >= 300 && status < 400) ||
            (declared !== undefined && (!/^\d+$/.test(declared) || Number(declared) > limit))) {
          fail();
          response.destroy();
          return;
        }
        const chunks = [];
        let size = 0;
        response.on('data', chunk => {
          if (done) return;
          size += chunk.length;
          if (size > limit) return fail();
          chunks.push(chunk);
        });
        response.on('end', () => {
          if (done) return;
          if (response.complete === false || (declared !== undefined && size !== Number(declared))) return fail();
          done = true;
          clearTimeout(timer);
          resolve({ status, finalUrl: url, responseText: Buffer.concat(chunks).toString('utf8') });
        });
      });
      request.on('error', fail);
      request.end(body);
    } catch (_) { fail(); }
  });
  return { promise, cancel };
}

module.exports = { startRequest };
