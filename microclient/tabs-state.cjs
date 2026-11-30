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
const file = directory => path.join(directory, 'sgs-toolbox-game-tabs.json');
const partitionFor = id => id === MAIN_TAB ? '' : partitionPrefix + id;

function readTabs(directory, channels) {
  const value = readJSON(file(directory), 32768);
  if (value?.version !== 1 || !Array.isArray(value.tabs)) return null;
  const containsChannel = id => channels.some(channel => channel.id === id);
  const primary = value.tabs[0];
  if (primary?.id !== MAIN_TAB || !containsChannel(primary.channelId)) return null;
  const tabs = [];
  for (const entry of value.tabs.slice(0, maxProfiles)) {
    if (!entry || !containsChannel(entry.channelId) || typeof entry.id !== 'string' ||
      (entry.id !== MAIN_TAB && !tabId.test(entry.id)) || tabs.some(tab => tab.id === entry.id)) continue;
    tabs.push({ id: entry.id, channelId: entry.channelId, open: entry.id === MAIN_TAB || entry.open === true,
      accountId: typeof entry.accountId === 'string' && accountId.test(entry.accountId) ? entry.accountId : null });
  }
  return { tabs, active: tabs.some(tab => tab.id === value.active && tab.open) ? value.active : MAIN_TAB,
    audioMode: audioModes.has(value.audioMode) ? value.audioMode : 'first' };
}

function createTabs(directory, channels, primaryChannel) {
  let value = readTabs(directory, channels) || {
    tabs: [{ id: MAIN_TAB, channelId: primaryChannel, open: true, accountId: null }], active: MAIN_TAB, audioMode: 'first'
  };
  function save(tabs, active, audioMode = value.audioMode) {
    writeJSON(file(directory), { version: 1, tabs, active, audioMode });
    return (value = { tabs, active, audioMode });
  }
  function change(id, changes, active = value.active) {
    const tabs = value.tabs.map(tab => tab.id === id ? { ...tab, ...changes } : tab);
    return save(tabs, active);
  }
  return {
    current: () => value,
    setAudioMode(mode) {
      if (!audioModes.has(mode)) throw new Error('声音策略无效');
      if (mode !== value.audioMode) save(value.tabs, value.active, mode);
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
    close(id) {
      const index = value.tabs.findIndex(tab => tab.id === id && tab.open);
      if (index <= 0) throw new Error('此标签不能关闭');
      const next = value.tabs.slice(0, index).reverse().find(tab => tab.open);
      return change(id, { open: false }, value.active === id ? next.id : value.active);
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
