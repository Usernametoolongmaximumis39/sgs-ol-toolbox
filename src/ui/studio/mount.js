import {acquirePluginStyles} from '../plugin-ui.js';
import {createIcon} from '../icons.js';
import {deskElements, mountQuickDesk} from './desk.js';
import {createGuidance, watchGuidance} from './guidance.js';
import {installBackgroundGuide} from '../background-guide.js';
import {createInformation} from './information.js';
import {createLocalConnections, mountLocalAccess} from './local-access.js';
import {separateWindows, viewport} from './separate.js';
import {reading} from './summary.js';
import {mount} from './index.js';

export function mountWorkspace({win, api, game, journal, shell, scope, sceneWatch, settings, manager, backgrounds, initPlans,
  themes, getAccount, origin, marketConnection, infoSources, deckEvents, microclient, development, beta, cli, feedbackRandomId, postFeedback}) {
  const owner = () => String(getAccount().id || '');
  const guidance = createGuidance({settings, getOwner:owner});
  async function microStatus(check = false) {
    const result = await win.__SGS_TOOLBOX_ORIGIN__(check ? 'check' : 'status');
    if (scope.closed) return;
    if (result?.checked) origin.accept(result.checked);
    if (typeof result?.pending === 'string') origin.downloaded(result.pending);
  }
  if (microclient && typeof win.__SGS_TOOLBOX_ORIGIN__ === 'function') {
    let pending = false;
    const refresh = () => {
      if (pending) return;
      pending = true;
      microStatus().catch(() => {}).finally(() => { pending = false; });
    };
    scope.timeout(refresh,3000);
    scope.interval(refresh,60000);
  }
  async function checkOrigin() {
    if (microclient) return microStatus(true);
    if (development) throw Error('本地演练不请求公开市场');
    const client = marketConnection.get(), before = origin.snapshot().verified;
    await client.checkCore?.();
    if (!scope.closed && origin.snapshot().verified <= before) return client.loadCatalog();
  }
  const desk = mountQuickDesk({win, shell, scope, origin, checkOrigin, guidance, owner, development, microclient});
  scope.add(sceneWatch.watch(desk.checkOwner,500,true));
  const info = createInformation({api, settings, owner, game, journal, scope, sceneWatch, shell, infoSources, guidance, deckEvents, microclient});
  const widgets = mount({win, scope, shell, themes, settings, info, desk, backgrounds, acquirePluginStyles,
    microclient, development, beta, feedbackRandomId, postFeedback, initPlans,
    coreStyles:shell.coreStyles, deskElements, createIcon, separateWindows, reading, viewport});
  widgets.search({desk, info, widgets, shell, manager, settings, guidance, game});
  const connections = createLocalConnections({win, scope, info, journal, sceneWatch, notify:shell.notify, cli});
  mountLocalAccess({desk,api:connections,info,shell,scope});
  widgets.enhance(manager);
  installBackgroundGuide({ backgrounds, manager, shell, settings, scope, window: win, suggestions: guidance.enabled });
  watchGuidance({win, game, scope, sceneWatch, owner, guidance, origin, canSuggest:info.suggestions, show:desk.showPrompt,
    isBusy:() => manager.initializing || !!desk.active() || shell.host.style.display === 'none'
      || shell.host.hasAttribute('data-edge-hidden') || !!shell.shadow.querySelector('input:focus,textarea:focus')});
  return desk;
}
