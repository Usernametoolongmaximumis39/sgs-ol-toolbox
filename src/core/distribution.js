import githubRoutes from '../shared/github-routes.cjs';
const { policy } = githubRoutes;

// Replaced at build time; source imports use the public distribution by default.
export const DEVELOPMENT = typeof __SGS_TOOLBOX_DEVELOPMENT__ !== 'undefined' && __SGS_TOOLBOX_DEVELOPMENT__;
export const BETA = typeof __SGS_TOOLBOX_BETA__ !== 'undefined' && __SGS_TOOLBOX_BETA__;
export const EDITION = typeof __SGS_TOOLBOX_EDITION__ !== 'undefined' ? __SGS_TOOLBOX_EDITION__ : DEVELOPMENT ? 'dev' : 'full';
export const MICROCLIENT = typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__;
export const LOCAL_APPEARANCE_SYNC = typeof __SGS_TOOLBOX_LOCAL_APPEARANCE_SYNC__ !== 'undefined' && __SGS_TOOLBOX_LOCAL_APPEARANCE_SYNC__;
export const UPDATE_MIRROR = typeof __SGS_TOOLBOX_UPDATE_MIRROR__ !== 'undefined' ? __SGS_TOOLBOX_UPDATE_MIRROR__ : '';
export const GITHUB_UPDATE_URL = policy.root.slice(0, -1);
export const STABLE_UPDATE_URL = 'https://update.3gs.xyz';
export const BETA_UPDATE_URL = STABLE_UPDATE_URL + '/beta';
export const PUBLIC_UPDATE_URL = BETA ? BETA_UPDATE_URL : STABLE_UPDATE_URL;
// Only used to migrate addresses in previously installed packages/settings.
export const RETIRED_DOWNLOAD_ORIGIN = 'https://' + githubRoutes.retiredHost;
export const isRetiredDownload = githubRoutes.isRetiredDownload;
export const GITHUB_MARKET_URL = GITHUB_UPDATE_URL + '/plugins';
export const LOCAL_MARKET_URL = 'http://127.0.0.1:17321';
export const RETIRED_MARKET_URL = RETIRED_DOWNLOAD_ORIGIN + '/plugins';
export const OSS_MARKET_URL = 'https://tools.3gs.xyz/sgs-toolbox/market';
export const HANGZHOU_MARKET_URL = 'https://chk-sgstools-hangzhou.oss-cn-hangzhou.aliyuncs.com/sgs-toolbox/market';
