export const WHALE_NIGHT = 'core.whale-night';
export const WHALE_DAY = 'core.whale-day';
export const WHALE_BROADCAST = 'whaleBroadcast';
export const whaleMode = id => id === WHALE_NIGHT ? 'night' : id === WHALE_DAY ? 'day' : '';
