import { downloadGithubFile } from './github-fetch.js';

export async function saveGithubFile(win, url, { sha256, bytes, publicNodes, filename, signal }) {
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > 100 * 1024 * 1024 || !/^[a-f0-9]{64}$/.test(sha256)) {
    throw Error('发布清单中的文件大小或 SHA-256 无效');
  }
  const data = await downloadGithubFile(win.fetch.bind(win), url, { context: win, adaptive: 'installer', limit: bytes, sha256, publicNodes, signal,
    timeout: 90000, verify: data => {
      if (data.length !== bytes) throw Error('文件长度与发布清单不符');
      return data;
    } });
  const link = win.document.createElement('a');
  link.download = filename;
  link.href = win.URL.createObjectURL(new win.Blob([data], { type: 'application/octet-stream' }));
  try { win.document.body.append(link); link.click(); }
  finally { link.remove(); win.setTimeout(() => win.URL.revokeObjectURL(link.href), 60000); }
}
