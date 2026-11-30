export const LEGACY_CARD_STYLES = new Map([
  ['gold-cards.classic', 'card-styles-extra.gold'],
  ['yjcm-cards.miao', 'card-styles-extra.miao'],
  ['yjcm-cards.zhuzhuxia', 'card-styles-extra.zhuzhuxia'],
  ['dafeiyu-cards.beta', 'card-styles-extra.dafeiyu'],
]);

export const removedOfficialCardStyles = new Set([
  'native-cards.classic', 'native-cards.general',
  'card-styles-extra.native-classic', 'card-styles-extra.native-general',
]);

export function officialCardStyle(side, id) {
  const key = typeof id === 'string' && /^local-official-card-(face|back)\.(0|[1-9]\d{0,4})$/.exec(id);
  if (!key || key[1] !== side) return undefined;
  return { id, native: { [side]: `${side === 'face' ? 'cardFace' : 'cardBack'}_${key[2]}` } };
}
