import { TOOLBOX_SYNC_KEYS, PLUGIN_SYNC_KEYS, ACCOUNT_SYNC_KEYS, syncPluginStorageKey } from './sync-preferences.js';
import { publicUserCode } from './public-sync-account.js';

// Only preferences travel between partitions. Never copy the entire origin,
// plugin library, account records, consent, receipts or transaction guards.
const common = new Set([...TOOLBOX_SYNC_KEYS, ...PLUGIN_SYNC_KEYS,
  'battleBackground', 'backgrounds:globalBackground', 'backgrounds:skinQuality',
  'audio-schemes:music', 'audio-schemes:voice', 'edgeDocked', 'hudFloatingPosition',
  'position', 'width', 'category', 'collapsed', 'peixiuAssist', 'cards:nativeSortOffset',
  'skins:crossHideClassic', 'skins:crossHideOl', 'skins:unlockFifthGradeEffects',
  'player-info:generalPools', 'shanhetu:showExtra', 'play-assist:tianshuGuide',
  'poker-lobby:countdown', 'poker-lobby:reveals', 'recharge:remindWeek', 'recharge:remindMonth',
]);
const uiKey = /^(?:openPluginGroup|pluginCollapsed):[a-zA-Z0-9:._-]{1,120}$/;
const byOwner = /^(?:general-pools:schemes:|ledger:threshold:|skins:(?:(?:cardMotion|cardFavorites|crossFavorites|crossMotion):|(?:localSkin|nativeVoice|skinPickerDraft|formRule|effectBindings)\.))(\d{1,10})(?:[:.][a-zA-Z0-9:._#-]{1,120})?$/;

export function profileKeys(code) {
  const account = String(Number(code));
  const personal = new Set(ACCOUNT_SYNC_KEYS.map(key => syncPluginStorageKey(key, account)));
  return key => {
    if (typeof key !== 'string' || !key.startsWith('sgstoolbox:')) return false;
    const name = key.slice('sgstoolbox:'.length);
    if (common.has(name) || uiKey.test(name)) return true;
    return !!code && (personal.has(name) || publicUserCode(byOwner.exec(name)?.[1]) === code);
  };
}
