'use strict';

const path = require('path');
const { randomBytes } = require('crypto');
const { readJSON, writeJSON } = require('./runtime-cache.cjs');

const MAIN_TAB = 'primary';
const accountId = /^[a-f0-9]{24}$/;
const tabId = /^[a-f0-9]{32}$/;
const partitionPrefix = 'persist:sgs-toolbox-game-';
const maxProfiles = 60;
const audioModes = new Set(['first', 'active', 'all', 'muted']);
const startupModes = new Set(['blank', 'restore']);
const file = directory => path.join(directory, 'sgs-toolbox-game-tabs.json');
const partitionFor = id => id === MAIN_TAB ? '' : partitionPrefix + id;

function readTabs(directory, channels) {
  const value = readJSON(file(directory), 32768);
  if (![1, 2].includes(value?.version) || !Array.isArray(value.tabs)) return null;
  const containsChannel = id => channels.some(channel => channel.id === id);
  const tabs = [];
  for (const entry of value.tabs.slice(0, maxProfiles)) {
    // Keep the partition when migrating an old Feihuo tab to the official login.
    const channelId = entry?.channelId === 7 ? 1 : entry?.channelId;
    if (!entry || !containsChannel(channelId) || typeof entry.id !== 'string' ||
      (entry.id !== MAIN_TAB && !tabId.test(entry.id)) || tabs.some(tab => tab.id === entry.id)) continue;
    // Android channel entry URLs carry short-lived signatures; keep their
    // profiles recoverable but never auto-open them on startup.
    const isEphemeralEntry = typeof channelId === 'string';
    const open = !isEphemeralEntry && (entry.open === true || (value.version === 1 && entry.id === MAIN_TAB));
    tabs.push({ id: entry.id, channelId, open,
      accountId: entry.channelId === channelId && typeof entry.accountId === 'string' && accountId.test(entry.accountId) ? entry.accountId : null });
  }
  return { tabs, active: tabs.some(tab => tab.id === value.active && tab.open) ? value.active : tabs.find(tab => tab.open)?.id ?? null,
    audioMode: audioModes.has(value.audioMode) ? value.audioMode : 'first',
    startupMode: value.version === 2 && startupModes.has(value.startupMode) ? value.startupMode : 'blank',
    noAutoSave: [1, 3, 5, 9].filter(id => Array.isArray(value.noAutoSave) && value.noAutoSave.includes(id)) };
}

function createTabs(directory, channels, primaryChannel) {
  const primary = { id: MAIN_TAB, channelId: primaryChannel, open: false, accountId: null };
  const hasPrimary = channels.some(channel => channel.id === primaryChannel);
  let value = readTabs(directory, channels) || {
    tabs: hasPrimary ? [primary] : [], active: null,
    audioMode: 'first', startupMode: 'blank', noAutoSave: []
  };
  // Closed account profiles keep their isolated storage, never a reopen list.
  const retained = tab => tab.open || tab.accountId || tab.id === MAIN_TAB;
  if (value.startupMode === 'blank') {
    value = { ...value, active: null, tabs: value.tabs.map(tab => ({ ...tab, open: false })) };
  }
  value.tabs = value.tabs.filter(retained);
  function save(tabs, active, settings) {
    const next = { ...value, ...settings, tabs: tabs.filter(retained), active };
    const stored = next.startupMode === 'restore' ? next : {
      ...next, active: null, tabs: next.tabs.map(tab => ({ ...tab, open: false })).filter(retained)
    };
    writeJSON(file(directory), { version: 2, ...stored });
    return (value = next);
  }
  function change(id, changes, active = value.active) {
    const tabs = value.tabs.map(tab => tab.id === id ? { ...tab, ...changes } : tab);
    return save(tabs, active);
  }
  return {
    current: () => value,
    autoSave: id => !value.noAutoSave.includes(id),
    setAutoSave(id, enabled) {
      if (![1, 3, 5, 9].includes(id) || typeof enabled !== 'boolean') throw new Error('密码保存设置无效');
      if (value.noAutoSave.includes(id) === enabled) {
        save(value.tabs, value.active, { noAutoSave: enabled ? value.noAutoSave.filter(item => item !== id) : [...value.noAutoSave, id] });
      }
    },
    setAudioMode(mode) {
      if (!audioModes.has(mode)) throw new Error('声音策略无效');
      if (mode !== value.audioMode) save(value.tabs, value.active, { audioMode: mode });
    },
    setStartupMode(mode) {
      if (!startupModes.has(mode)) throw new Error('启动方式无效');
      if (mode !== value.startupMode) save(value.tabs, value.active, { startupMode: mode });
    },
    create(channelId) {
      if (!channels.some(channel => channel.id === channelId)) throw new Error('当前微端不支持此渠道');
      if (value.tabs.length >= maxProfiles) throw new Error('已达到标签和账号分区上限，请先关闭不用的标签或清理本机账号。');
      const id = randomBytes(16).toString('hex');
      return save([...value.tabs, { id, channelId, open: true, accountId: null }], id);
    },
    select(id) {
      const tab = value.tabs.find(entry => entry.id === id);
      if (!tab) throw new Error('标签不存在');
      return id === value.active ? value : change(id, { open: true }, id);
    },
    close(id) {
      const index = value.tabs.findIndex(tab => tab.id === id && tab.open);
      if (index < 0) throw new Error('此标签不能关闭');
      const active = value.active === id ? value.tabs.slice(0, index).reverse().find(tab => tab.open)?.id ??
        value.tabs.slice(index + 1).find(tab => tab.open)?.id ?? null : value.active;
      return change(id, { open: false }, active);
    },
    forAccount(channelId, savedId) {
      const matches = value.tabs.filter(tab => tab.channelId === channelId && tab.accountId === savedId);
      // After a manual account switch more than one profile can refer to the
      // same login. Reuse an open tab before reopening an old partition.
      const primary = matches.find(tab => tab.id === MAIN_TAB);
      return primary?.open ? primary : matches.find(tab => tab.open) ?? primary ?? matches[0];
    },
    reuse(sourceId, targetId, { activate, discard }) {
      const tabs = value.tabs.filter(tab => !discard || tab.id !== sourceId).map(tab => {
        if (tab.id === targetId) return { ...tab, open: true };
        if (tab.id === sourceId) return { ...tab, open: false };
        return tab;
      });
      const active = activate ? targetId : value.active === sourceId ?
        tabs.find(tab => tab.open && tab.id !== targetId)?.id ?? targetId : value.active;
      return save(tabs, active);
    },
    move(id, targetId, side) {
      const open = value.tabs.filter(tab => tab.open);
      const source = open.findIndex(tab => tab.id === id);
      const target = open.findIndex(tab => tab.id === targetId);
      if (source < 0 || target < 0 || !['before', 'after'].includes(side)) throw new Error('标签排序位置无效');
      const index = target + Number(side === 'after') - Number(source < target);
      if (source === target || source === index) return value;
      open.splice(index, 0, open.splice(source, 1)[0]);
      let next = 0;
      return save(value.tabs.map(tab => tab.open ? open[next++] : tab), value.active);
    },
    link(id, savedId) {
      const current = value.tabs.find(tab => tab.id === id);
      if (current && current.accountId !== savedId) change(id, { accountId: savedId });
    },
    unlink(channelId, savedId) {
      if (!value.tabs.some(tab => tab.channelId === channelId && tab.accountId === savedId)) return;
      save(value.tabs.map(tab => tab.channelId === channelId && tab.accountId === savedId ? { ...tab, accountId: null } : tab), value.active);
    }
  };
}

module.exports = { MAIN_TAB, accountId, partitionFor, readTabs, createTabs };
