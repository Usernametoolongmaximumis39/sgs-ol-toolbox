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
    startupMode: value.version === 2 && startupModes.has(value.startupMode) ? value.startupMode : 'restore' };
}

function createTabs(directory, channels, primaryChannel) {
  const primary = { id: MAIN_TAB, channelId: primaryChannel, open: true, accountId: null };
  const hasPrimary = channels.some(channel => channel.id === primaryChannel);
  let value = readTabs(directory, channels) || {
    tabs: hasPrimary ? [primary] : [], active: null,
    audioMode: 'first', startupMode: 'blank'
  };
  // Always boot into the redesigned Start Page while keeping every saved
  // session profile, partition, and account link recoverable on demand.
  value = { ...value, startupMode: 'blank', tabs: value.tabs.map(tab => ({ ...tab, open: false })), active: null };
  function save(tabs, active, settings) {
    const next = { ...value, ...settings, tabs, active };
    writeJSON(file(directory), { version: 2, ...next });
    return (value = next);
  }
  function change(id, changes, active = value.active) {
    const tabs = value.tabs.map(tab => tab.id === id ? { ...tab, ...changes } : tab);
    return save(tabs, active);
  }
  return {
    current: () => value,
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
      if (value.tabs.length >= maxProfiles) throw new Error('已达到会话数量上限，可从新建菜单重新打开已有会话。');
      const id = randomBytes(16).toString('hex');
      return save([...value.tabs, { id, channelId, open: true, accountId: null }], id);
    },
    select(id) {
      const tab = value.tabs.find(entry => entry.id === id);
      if (!tab) throw new Error('标签不存在');
      return id === value.active ? value : change(id, { open: true }, id);
    },
    restoreAll() {
      const restorable = value.tabs.filter(tab => !tab.open && typeof tab.channelId !== 'string');
      if (!restorable.length) return value;
      const tabs = value.tabs.map(tab => !tab.open && typeof tab.channelId !== 'string' ? { ...tab, open: true } : tab);
      const active = value.active ?? restorable[0].id;
      return save(tabs, active);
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
      return matches.find(tab => tab.id === MAIN_TAB) ?? matches[0];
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
