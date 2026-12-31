import { loadBundledPackages } from './bundled-plugins.js';
import { BETA, DEVELOPMENT } from './distribution.js';
import {
  REPLACED_APPEARANCE_PACKAGES, REPLACED_BACKGROUND_PACKAGES, REPLACED_BAISHENG_PACKAGES,
  REPLACED_CARD_PACKAGES, REPLACED_EFFECT_PACKAGES, REPLACED_REWARD_PACKAGES,
  REPLACED_SHANHETU_PACKAGES, REPLACED_SKIN_PACKAGES,
} from './version.js';

export async function registerBundledPackages(manager, scope, onlyPlugin) {
  let packages;
  try {
    packages = loadBundledPackages();
    if (!Array.isArray(packages)) throw new Error('插件清单格式无效');
  } catch (error) {
    manager.errors.push('无法读取随附插件，请重新安装完整脚本。' + (error?.message || error));
    return;
  }
  const replacements = { cards: [...REPLACED_CARD_PACKAGES, '5bc2a680dc08a290fa5334b3856dbaff5274f2d31a19834733fabbe0ed043d6d'],
    ledger: ['87bad8fa0078cbe3d1ec5e68906dc602c1c0eb55edff2dc28554f0b27c980ccb'],
    backgrounds: REPLACED_BACKGROUND_PACKAGES,
    'daily-rewards': REPLACED_REWARD_PACKAGES, effects: REPLACED_EFFECT_PACKAGES, skins: REPLACED_SKIN_PACKAGES,
    shanhetu: REPLACED_SHANHETU_PACKAGES,
    baisheng: REPLACED_BAISHENG_PACKAGES, appearances: REPLACED_APPEARANCE_PACKAGES,
    studio: [
      '9ddf3fa46460c2ef14351ab611ffa99e0efe05f9c80d1f8a01b1109039a158d5',
      '41c726f33141f7eae3b161ccba6cf41dd671a149482a5495609313dec1a3f096',
      ...(DEVELOPMENT ? ['f729e8e0a063812abc6fd32dc66327c6c8644af3e9e957d9089d51af72523044'] : []),
    ],
    ...(DEVELOPMENT && { 'audio-schemes': ['14a5455d7b39fa219e23a37b47fb84160fbf240a70de9d4de25dad656e84cdbf',
      '8089902eff8bd8e4183cf34db7841decc849f1debb33b2ca2003467787a6e8cd'],
      social: ['eedafdde424b6459a73f1ace3733ea2be8113980ece70b3b402dc37dcb2335da'] }) };
  // Exact 0.7.33/34 beta payloads only. The manager preserves disabled and rollback choices.
  if (BETA) Object.assign(replacements, {
    'focus-cockpit': ['5fb2706a6409208831ad9276b6f13074317d205af76c7e54d8db4ddf5982b960'],
    'nemesis-atlas': ['49931a41bdac49d5704c3824f52a4d48841c0ce87e799ddcb941bc62e1b72546'],
    'skill-sandbox': ['88ed40c9b488e1ec3b6984ae42575f93697eb67ca0233e2d00b6b6845916f05f'],
    'threat-radar': ['9de2170022084be34d94cc60b1cc27a3a65f10f2af18b3a30753171b335c3a4d'],
    'hotkey-peek': ['c10c11f1bd632cde85dab1d5fef88bf3457ac17b564250b728df187df79f672c'],
    'tactical-announcer': ['78fb8fba41f60e70391100cf909a877f025aeffb237de9f5232b530b5d22fe16'],
    'yuanbao-actuary': ['1df98b26d3a01e5ffb25285e92e942d9c056d9ed944b2aa0692116b49348e3a5'],
    'shanhe-run': ['254d1a308bcfa387b69a839319b6fdac203def20b88c1a8326278e7a3359224a', '15c246dcaa821bec9c27cd8566c55bbf750a3ed6e18cf4b898a95b5bee6b9c6a']
  });
  if (BETA) replacements.ledger.push('34d9cc674d6a6de1bc4e864971534cefbec0ea52bc4353dfeea2a8177a4093de');
  if (DEVELOPMENT) replacements.ledger.push('149155e68884c22eb027d41cb5ce46829d3441bd8365567515b9a00d86837542');
  // Verified 0.7.124-dev packages. Keep disabled, uninstalled and rolled-back choices.
  if (DEVELOPMENT) {
    replacements.studio.push('7faa4af18602fe1163575b2491e50d8851bc5e559dafdade50dbe04fe76c7f43');
    replacements['social'] = [...(replacements['social'] ?? []), '6169602aad76d0c542ce6704ae85c187d85e07c542b5d1c0251b15547525cd38'];
    replacements['player-info'] = [...(replacements['player-info'] ?? []), 'a2f20865b73a3b2e9259bc2e53ea9bc9f96b9c381dce7d39327a212145365e6f'];
    replacements['shanhetu'] = [...(replacements['shanhetu'] ?? []), 'be2e10827494d1c8a42c9ff9a1b3240c2891d55bad4d6b89609d56539642aee1'];
    replacements['cards'] = [...(replacements['cards'] ?? []), '62875c7efa3e626e6e31ee501168df0c5a8db02dfe3cb091ff7b873a78444b78'];
    replacements['play-assist'] = [...(replacements['play-assist'] ?? []), '4e85326ad63845fc449b01d4787e211dcfd1900488db3449ed02df4a6e9e67fe'];
    replacements['taoyuan'] = [...(replacements['taoyuan'] ?? []), '8bd8f25db721f1ed8c19b2612ec23a71f8d181092f1afd6bf489a351fb290cb5'];
    replacements['effects'] = [...(replacements['effects'] ?? []), 'b42ddffe3d49aaa66d3471b59d2102984ff3649def6ad74f22d26a205020ff10'];
    replacements['skins'] = [...(replacements['skins'] ?? []), 'cb3c33f02a2de69beb11e207e703fdf4bfb6cfe6bb8a10a80070647cc1135095'];
    replacements['poker-lobby'] = [...(replacements['poker-lobby'] ?? []), '126c3bc622fae412a43a821803039ecf92489f34f9e2f166e902a5c13f2df033'];
    replacements['ledger'] = [...(replacements['ledger'] ?? []), '76a03602bd14b51cc6f71544022edd38e4a9865148f77f82724572a0e2db0d2b'];
  }
  if (DEVELOPMENT) replacements['poker-lobby'].push('7799e10be4efc8a802688b84087c656399102a48bf2a8e425a0d18be3abc8159');
  if (DEVELOPMENT) replacements['shanhetu'].push('48583aa15c67e322415db8c996ee0de9022fb33aa0b17942bba05a575b4c3a76');
  if (DEVELOPMENT) replacements['skins'].push('ca1380656598de15182fc7ab81406846d00c7aa0130970181ec8452f9189ac8b');
  if (DEVELOPMENT) replacements.taoyuan.push(
    'ea5f0bffbdcd4a4efdbdc337bcfdd9220313ecbf56f548dd062e1df0a1fedee0',
    '5725db84602854301d585bb356fdd8cf6ee5dc9a5247c39a5fc6e967049b3664',
    'a7246028dd7904b3066e8f658854ffe116586a0f056eb15abc3782dfd104eef3',
    '4cefb18b9c96b2fb0cc775a3f3a6b72be7e45ef1c00140691997834fa35e9b01',
    'de133f476b12071d9f1222fdadf9dff8b772755b54200e60586b6fcebafe8e01',
  );
  if (DEVELOPMENT) replacements['daily-rewards'] = [...REPLACED_REWARD_PACKAGES,
    'ccec5387e624d4024fbbe8111bd3c8779964d28960a20d37fae4b8418fb8bcec',
    '3c02adc767664fed1fc943d94cdd4599e6c7c8f94bcfef978016d9d36bc653c5'];
  if (DEVELOPMENT) replacements.appearances = [...replacements.appearances,
    '05c496756d63ca2ec7d317373d6f8423256cac1bdd9b48af8fae5bea720668a9',
    '76ff6600854b8283e5bed658a1078cc2e6a61ecf0abfd2c56847ae7d3019a267',
    'f58af5e65b29699995e5584d7ccccf6736842e91f16fa808f651a711aaa3c358',
    'c3134f1d056e594e34f1a497c4225697bff6fa9f9d10f4c4f73d921db177e1de',
    'c12ce76de32919c4217ce01dd8b9d6fc1ed18ecbffa679de1355d2976cb86919',
    '4bf68b25872f7cf7b02e9b681d08c14cbd1611ed6202ef0eafee419e6a6e64cd',
    '772f3e63bbcd1c23bbcd01fbd57679f66aad1802d37250008aa67695a15aa603',
    '14cc9f729a36ec1168d889feb62be3b22cfebfcd62ff52a8befb72169c3947a9',
    '55510a34c82f555983cdb2b27956e4262d28efc9f84aacc20178db68f4578bd0'];
  if (DEVELOPMENT) replacements.backgrounds = [...replacements.backgrounds,
    '28a4644e1f0a1fbc5e4e04096c647f10e97b11da4d9b1e96139667c77403a87e',
    '9179358de3c4aedd40c8d165a30d8555288cbf63cd22785614c5da6a5702289c',
    '841fe43ae1fa9f08538a6422c4b1affce14885471f8a83ac3ee273492235aad9',
    'e2f3718f5147aaca38751d90a0418c0d30b9eec0328867ad84235ad945cda404'];
  if (DEVELOPMENT) replacements.skins = [...replacements.skins,
    '18ef06cfd02ebb76cebe9afbe64ce9e9d5b928ebc5d4dac1940b0299f06c946d',
    '90ac71ed065c63ab12ccbdb03a1a37c157930e4fe41978519722abcd661134a7',
    '4ef5c209cb642ac57caaeec1d8a3b254749c37cb6eb06751b1082d61447ea7e9',
    '25427f7e9ef28da6a562c90fad9c7acb59a78e62cab236c3f89ecafc2e60d435',
    'd8b140dd368638bfbff166ff248fd3f2cf4edfbabea5ec04a4c7d072d55fcaf8',
    '9f20a14d5af70090355a969e5725d8a87c079059ecb4c3e0aa06832741d30055',
    'ba116c0200059e47912bd61369d25a795479d81a6151b405bd8ab2f09e71f105',
    '0417750e9adf58018a212abd22ba229f7a337f45540bf628892d675c6b35a4e4'];
  if (DEVELOPMENT) replacements.shanhetu = [...replacements.shanhetu,
    '6ad715a08c3c4ae0bfdbbd73867d8c0b9c19999f33ee3142dc58dc7bfdcf4c94',
    '5aad372410225cd9403d1db37896ae2914c78b327382fc43382487e68b517f1c',
    '5d8166ef9f2acaf8c6c788edfbcda43e8d5df456a0e465f86168df7393063748',
    '326f41f22c93892282e2875ff8d89287527c2d5b592fe1d64558992283a2598f',
    '49eca039ea1f63c95e898230d92dab8ac3a99b89e2b264853fabb1080be39f08',
    '647fea501412c4ae56be3424d6e4d86e0e2ed46635ee592ff15da5854a38917d',
    '7800a14951460882b153870c37c7c1b6bafcd54db626b70b8a6d11bed5b82cb6'];
  if (DEVELOPMENT) replacements.cards = [...replacements.cards,
    'ff578a1e34c6a4e6ff66c4bac3832ce6735be769e043676f749e4334921aacd0',
    '1cb8356638ef3b0463d77b166e34d391de0e99c0da1434320c8bbc42b69e1320'];
  for (const pkg of packages) {
    const { id } = pkg.manifest;
    if (onlyPlugin && id !== onlyPlugin && !(onlyPlugin === 'gaizhu' && id === 'baisheng') &&
      !(DEVELOPMENT && onlyPlugin === 'cli' && ['appearances', 'ledger', 'studio'].includes(id))) continue;
    await manager.registerBundled(pkg, replacements[id] || []).catch(() => {});
    if (scope.closed) return;
  }
}
