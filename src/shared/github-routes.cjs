'use strict';

const policy = require('./github-policy.json');
const retiredHost = 'dl.3gs.xyz';
const cardAsset = /^card-art\/[a-z][a-z0-9._-]*\/[\w.+-]+\/[a-zA-Z0-9][\w.-]*\.(?:atlas|png|webp)$/;
const audioAsset = /^audio\/audio-schemes\/\d+\.\d+\.\d+\/[a-z0-9-]+\.mp3$/;

// Match the DNS name even with a terminal dot or an explicit port.
function isRetiredDownload(url) {
  return url.hostname.replace(/\.+$/, '') === retiredHost;
}

// Old packages can still name the retired host. Only migrate known public
// assets, never forward a query, account information or an arbitrary path.
function assetAddress(url) {
  if (!isRetiredDownload(url)) return url.href;
  const file = url.pathname.slice(1);
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash ||
      !(cardAsset.test(file) || audioAsset.test(file))) throw Error('旧下载服务已关闭，素材地址无效');
  return policy.root + file;
}

// Only anonymous public file URLs can be translated. Never forward a query,
// credentials or a signed asset redirect to another provider.
function rawFile(url) {
  if (typeof url !== 'string' || /[?#\\\s]|\/(?:\.|\.\.)(?:\/|$)/.test(url)) return null;
  const match = /^https:\/\/raw\.githubusercontent\.com\/([\w.-]+\/[\w.-]+)\/([\w.+-]+)\/(.+)$/.exec(url);
  if (!match) return null;
  const [, repository, ref, file] = match;
  if (file.split('/').some(part => !part || /%(?:2e|2f|5c|25|0[ad])/i.test(part))) return null;
  const cdnPath = '/gh/' + repository + '@' + ref + '/' + file;
  return { repository, ref, file, origin: url,
    contents: 'https://api.github.com/repos/' + repository + '/contents/' + file + '?ref=' + encodeURIComponent(ref),
    cdns: policy.cdns.map(base => base + cdnPath), proxies: proxyUrls(url) };
}

function goldenAsset(url) {
  const source = rawFile(url);
  return !!source && source.repository === 'dafeiyu-6668/sgs-golden-cards' &&
    /^[a-f0-9]{40}$/.test(source.ref) &&
    /^\d+\.\d+\.\d+\/(?:cards[1-7]?\.png|(?:regular|card)\.atlas|(?:regular|extended|back)\.webp)$/.test(source.file);
}

function olSkinAsset(url) {
  const source = rawFile(url);
  return !!source && source.repository === rawFile(policy.root + 'release.json').repository &&
    /^[a-f0-9]{40}$/.test(source.ref) &&
    /^ol-skins\/\d+\.\d+\.\d+\/\d+\/(?:static\/(?:full|portrait|seat)\.png|dynamic\/(?:beijing|qianjing|daiji|xingxiang)(?:_\d+)?\.(?:png|atlas|json))$/.test(source.file);
}
function proxyUrls(url) { return policy.proxies.map(base => base + '/' + url); }

module.exports = { policy, rawFile, proxyUrls, retiredHost, isRetiredDownload, assetAddress, cardAsset, audioAsset, olSkinAsset, goldenAsset };
