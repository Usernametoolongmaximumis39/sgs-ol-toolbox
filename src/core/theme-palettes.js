// Declarative palettes only; core owns selection, persistence and disposal.
export const THEMES = [
  { id: 'themes.jade', name: '青瓷', description: '墨绿底色，温润青玉', tokens: {
    bg: '#15211f', surface: '#1d2d28', raised: '#2c4037', text: '#e1ede6', muted: '#a7bfb1', accent: '#a2cbaa', border: '#486556', danger: '#f0a29a',
  } },
  { id: 'themes.blue', name: '霁蓝', description: '深海静夜，清透天青', tokens: {
    bg: '#161f2c', surface: '#202d3f', raised: '#2d3d52', text: '#e1eaf4', muted: '#a7bbd3', accent: '#91bcee', border: '#4b6382', danger: '#efaaa6',
  } },
  { id: 'themes.violet', name: '紫宸', description: '烟紫层次，淡藤微光', tokens: {
    bg: '#221d2a', surface: '#302737', raised: '#403348', text: '#eee6f2', muted: '#c1aecb', accent: '#c9a6df', border: '#6d577c', danger: '#f0a29a',
  } },
  { id: 'themes.cinnabar', name: '朱砂', description: '暗红漆色，柔和绯霞', tokens: {
    bg: '#281b1c', surface: '#372527', raised: '#493236', text: '#f3e3de', muted: '#cfb0a7', accent: '#e9a590', border: '#79554f', danger: '#ff9caa',
  } },
  { id: 'themes.silver', name: '霜银', description: '冷灰留白，素净银辉', tokens: {
    bg: '#1c2229', surface: '#272f39', raised: '#36404d', text: '#e8edf2', muted: '#b3bfcc', accent: '#c5d3e3', border: '#5b6a7d', danger: '#f0a29a',
  } },
  { id: 'themes.ricepaper', name: '宣纸', description: '暖白纸色，墨字茶金', tokens: {
    bg: '#faf7ef', surface: '#f3eee2', raised: '#e9e1d1', text: '#342e25', muted: '#62594b', accent: '#77521d', border: '#b7a78c', danger: '#a12c35', scheme: 'light',
  } },
  { id: 'themes.daybreak', name: '晴岚', description: '清浅天光，远山青蓝', tokens: {
    bg: '#f4f8fb', surface: '#eaf1f6', raised: '#dce7ef', text: '#243849', muted: '#4b6071', accent: '#23597c', border: '#9cb3c4', danger: '#a12c40', scheme: 'light',
  } },
  { id: 'themes.blossom', name: '桃夭', description: '柔白胭脂，淡雅春桃', tokens: {
    bg: '#fcf6f5', surface: '#f6ebe9', raised: '#edddda', text: '#442e32', muted: '#6e545a', accent: '#853b50', border: '#c3a2a6', danger: '#a12b36', scheme: 'light',
  } },
];

// The original "themes.*" set is also used when migrating the old palette
// plugin. Illustrated skins are core-owned, outside that plugin's namespace.
import { WHALE_NIGHT, WHALE_DAY } from '../shared/whale-mode.js';
export { WHALE_NIGHT, WHALE_DAY, WHALE_BROADCAST, whaleMode } from '../shared/whale-mode.js';
export const WHALE_THEMES = [
  { id: WHALE_NIGHT, name: '深海星潜 · 鲸鱼娘', description: '夜蓝微光，冰青潮汐', tokens: {
    scheme: 'dark', bg: '#0c1530', bg2: '#101f45', surface: '#122044', raised: '#192c5c',
    text: '#eaf4ff', muted: '#9ebae0', accent: '#4d6bfe', accent2: '#67e8f9',
    border: '#345986', danger: '#fb7185', radius: '14px',
    backdrop: 'radial-gradient(ellipse at 12% 0%,#1e51885c,transparent 38%),radial-gradient(ellipse at 98% 94%,#364ac73b,transparent 48%),linear-gradient(160deg,#101f45,#0c1530 68%)',
    card: 'radial-gradient(ellipse at 6% 0%,#287ec32b,transparent 62%),linear-gradient(115deg,#182e5952,transparent)',
    compact: 'radial-gradient(ellipse at 8% 0%,#18618c99,transparent 48%),radial-gradient(ellipse at 92% 95%,#28449a8c,transparent 58%),linear-gradient(120deg,#122044,#0c1530)',
  } },
  { id: WHALE_DAY, name: '冰海奶芙 · 鲸鱼娘', description: '冰川晴蓝，柔白云海', tokens: {
    scheme: 'light', bg: '#f0f6ff', bg2: '#dcecff', surface: '#ffffff', raised: '#e6f0ff',
    text: '#0f172a', muted: '#475569', accent: '#4d6bfe', accent2: '#38bdf8',
    border: '#bfd5f8', danger: '#b42346', radius: '14px',
    backdrop: 'radial-gradient(ellipse at 90% 0%,#cbe7ff,transparent 48%),linear-gradient(145deg,#f8fbff,#f0f6ff 70%,#e5f1ff)',
    card: 'radial-gradient(ellipse at 0% 0%,#e5f2ff88,transparent 70%),linear-gradient(135deg,#ffffff96,#f7fbff54)',
    compact: 'radial-gradient(ellipse at 96% 100%,#b4dfff,transparent 58%),linear-gradient(100deg,#ffffff,#edf6ff 72%)',
  } },
];
// Black gold and jade occupy the first row. Keep the two skins together.
export const BUILTIN_THEMES = [THEMES[0], ...WHALE_THEMES, ...THEMES.slice(1)];
