import { loadBundledPackages } from './bundled-plugins.js';
import { DEVELOPMENT } from './distribution.js';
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
  const replacements = { cards: REPLACED_CARD_PACKAGES, backgrounds: REPLACED_BACKGROUND_PACKAGES,
    // Pilot Full overlay. Only migrate verified earlier packages once, retaining rollback.
    'poker-lobby': [
      'e11ddff6606d76f0b4f618e86332f25988249161cc104db9cabe2a3f2d456705',
      '3527293f61df87c7fbf0d1888e76ea7c3f427b6631e6eaabeee1e246695b2a41',
      '3f744abd2ed70e97171a58a8ed8ea4a617e00f3a542aff08a1f443aaecfaa946',
      '0e1189363de5c1982f55cf5312965e962147a1b2b54e8b893e8afb9fda708e08',
      'b6ca0e858bc012a32558d4bad377fbafd93edbc3c06f2147177815f6f1c43a30',
      '0c53bce615440d04f297325e8117465a0dae09b430efc316dc23ec7f61b683c1',
      '9c17d5d3e6e8c1884335da6c6e964991c8b27a9309b04fa8e82d5bd06dd524fd',
      '6ccd95c207fa0a9e4a2ef537007dd30a8f51ac1f9253a3331cbcdd5c1cb9e8c0',
      'c005b6d3daa64a7c039c20ebece545c1dd3fda2fdb2b1d9302be656109545c49',
      'a8089ef5e48fb5fca00edef16c2a5a99e0efcfa02ed2e168f852bee174c30408',
      '2f503f1f5c28ff3b2a8a8350bddc7c129d2084b0a33acce40ddaf560743aaad3',
      '0e76cf1f2f56724e79e30a3d446d9be7bc72861518dfc69b2e03f7d05c1faf56',
      '14d99f78354486482822b9f1a5ff4b8c03acc37a1747cb2dc48e2418b2afbd1b',
      '2ffb2a82073386864a830353fb814370c4ccd5b5f0ddbb21b77b9680726af68e',
      '7c0d51491324f4bc16e7c8eab7c4b12ab6cd98be3d469b9c32f34913bdedd158',
    ],
    'daily-rewards': REPLACED_REWARD_PACKAGES, effects: REPLACED_EFFECT_PACKAGES, skins: REPLACED_SKIN_PACKAGES,
    shanhetu: REPLACED_SHANHETU_PACKAGES,
    baisheng: REPLACED_BAISHENG_PACKAGES, appearances: REPLACED_APPEARANCE_PACKAGES,
    ...(DEVELOPMENT && { 'audio-schemes': ['14a5455d7b39fa219e23a37b47fb84160fbf240a70de9d4de25dad656e84cdbf',
      '8089902eff8bd8e4183cf34db7841decc849f1debb33b2ca2003467787a6e8cd'],
      social: ['eedafdde424b6459a73f1ace3733ea2be8113980ece70b3b402dc37dcb2335da'],
      ledger: ['149155e68884c22eb027d41cb5ce46829d3441bd8365567515b9a00d86837542'] }) };
  replacements['poker-lobby'] = [...(replacements['poker-lobby'] || []), 'c6e913cac719fc6f3589242181001317895750355229b48043cdbf466a8feb7f'];
  replacements['player-info'] = [...(replacements['player-info'] || []), '0626d334a3bfd3060f00b758e032ed96de5fb751bc72b58a6fe7a423f3412558'];
  replacements['skins'] = [...(replacements['skins'] || []), '800d581f746fb5daffef31b04010fbae43a975ccfe826183a4a405c582c51e77'];
  replacements['cards'] = [...(replacements['cards'] || []), 'c0388491b53d8c8d477d0d44996d56872852d5062453ebf67cee7402fe3bdbf4'];
  replacements['daily-rewards'] = [...(replacements['daily-rewards'] || []), '644cfa450492b5772c331d729c069256ce27272d85ced5de9959570e64a6d0e0'];
  replacements['backgrounds'] = [...(replacements['backgrounds'] || []), '65528ee17d6aa76507c76686e7fd018deace09b4f9e9afbd42dec88437eeebf6'];
  replacements['play-assist'] = [...(replacements['play-assist'] || []), '498434137892cdc4bf60f69f88c20f1d95f39d827c8b05b12bb781a957c1ee05'];
  replacements['gaizhu'] = [...(replacements['gaizhu'] || []), 'f375c6d745d5cfd1c6f59e9f2a89a386eec50549a32d93ffd6663a8ba6be1a29'];
  if (DEVELOPMENT) replacements['daily-rewards'] = [...REPLACED_REWARD_PACKAGES,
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
    if (onlyPlugin && id !== onlyPlugin && !(onlyPlugin === 'gaizhu' && id === 'baisheng')) continue;
    await manager.registerBundled(pkg, replacements[id] || []).catch(() => {});
    if (scope.closed) return;
  }
}
