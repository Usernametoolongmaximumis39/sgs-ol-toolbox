import { changelog } from '../core/changelog.js';
import { CORE_VERSION } from '../core/version.js';

export const hasChangelog = changelog.version === CORE_VERSION && !!changelog.previous && changelog.entries.length > 0;

export const CHANGELOG_STYLES = `
.footer [data-changelog]{white-space:nowrap;color:var(--sgs-accent);padding:3px 2px;margin:-3px 0}
.release-notes{line-height:1.6;overflow-wrap:anywhere;font-size:12px}
.release-notes h3{margin:0;font-size:14px;color:var(--sgs-text)}
.release-notes article{padding:10px 0;border-bottom:1px solid var(--sgs-border)}
.release-notes h4{margin:0;color:var(--sgs-text);font-size:13px}
.release-notes h4 span{color:var(--sgs-accent);font-size:11px;margin-right:8px}
.release-notes p{margin:4px 0 0;color:var(--sgs-muted)}
.release-notes a{display:inline-block;color:var(--sgs-accent);padding:9px 0 4px;text-underline-offset:3px}
.release-notes a:focus-visible,.footer [data-changelog]:focus-visible{outline:1px solid var(--sgs-accent);outline-offset:2px}
`;

export function changelogPanel(el) {
  return {
    id: 'core:changelog', title: '更新日志', pluginIcon: 'info',
    render(root) {
      root.className = 'release-notes';
      root.append(el('h3', '本版变化 · ' + CORE_VERSION));
      root.append(el('p', '对比上一公开版 ' + changelog.previous));
      for (const [kind, title, detail] of changelog.entries) {
        const article = el('article'), heading = el('h4');
        heading.append(el('span', kind), title);
        article.append(heading, el('p', detail));
        root.append(article);
      }
      const more = el('a', '在 GitHub 查看历次更新 ↗');
      more.href = 'https://github.com/Usernametoolongmaximumis39/sgs-ol-toolbox/releases';
      more.target = '_blank';
      more.rel = 'noopener noreferrer';
      root.append(more);
    },
  };
}
