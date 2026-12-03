import { findBoundTarget } from './bound-records.js';

export function createAutoInviteBind(ctx, defaultPool = "") {
  const codePattern = /^[A-Za-z0-9]{8}$/;
  const pairPattern = /^[a-f0-9-]{36}$/;
  const slot = "invite-contribution-v4";
  const statuses = new Set(["waiting", "matched", "review", "full"]);
  let message = "";
  let statusNode;
  let nextPoll = 0;
  let nextRefresh = 0;
  let running = false;
  let activePoll;

  function show(text) {
    message = text;
    if (statusNode && statusNode.textContent !== text) statusNode.textContent = text;
  }

  function originOf(value) {
    try {
      const url = new URL(value);
      if (url.protocol === "https:" && !url.username && !url.password &&
          url.pathname === "/" && !url.search && !url.hash) return url.origin;
    } catch {}
    return "";
  }

  const account = () => ctx.native.account().id;
  const legacy = id => ctx.storage.get(slot + ":" + id, {}) || {};
  const selected = id => {
    const act = ctx.storage.get(slot + ":activity:" + id, legacy(id).act);
    return Number.isSafeInteger(act) && act > 0 ? act : null;
  };
  const read = (id, act) => {
    const stored = ctx.storage.get(slot + ":" + id + ":" + act, null);
    if (stored) return stored;
    const previous = legacy(id);
    // Old pending entries may contain a result for another target. Existing
    // claims can be recovered from the queue after the player opts in again.
    return act && act === previous.act ? { ...previous, pending: null, enabled: false } : {};
  };
  const save = (id, act, values) => ctx.storage.set(slot + ":" + id + ":" + act, { ...read(id, act), ...values });
  const current = (id) => !ctx.scope.signal.aborted && account() === id;
  const stillEnabled = (id, act, generation) => {
    const saved = read(id, act);
    return current(id) && selected(id) === act && saved.enabled && saved.generation === generation;
  };

  function captureWindow() {
    const stage = ctx.window.Laya?.stage;
    if (!stage) return;
    const queue = [stage];
    for (let i = 0; i < queue.length; i++) {
      const node = queue[i];
      if (!node || node.destroyed || node.visible === false || node.alpha === 0) continue;
      if (node.enterSt === 1 && node.inputtxt && node.bindProgressTxt &&
          typeof node.onBindBtnClick === "function" && typeof node.isUnavailable === "function" &&
          typeof node.mgr?.RequestBind === "function" && Number.isSafeInteger(node.ActId) &&
          node.ActId > 0 && node.Config?.dailyBindLimit === 3) return node;
      if (Array.isArray(node._children)) {
        for (const child of node._children) {
          if (queue.length >= 2500) break;
          queue.push(child);
        }
      }
    }
  }

  // Keep the manager after the original binding dialog closes or is recreated.
  let manager;
  let cachedAccount;
  function selectActivity(id) {
    if (cachedAccount !== id) {
      cachedAccount = id;
      manager = undefined;
    }
    const previous = selected(id);
    const view = captureWindow();
    if (!view) return previous;
    manager = view.mgr;
    if (previous !== view.ActId) {
      if (previous) {
        const old = read(id, previous);
        save(id, previous, { enabled: false });
        leave(id, previous, old.generation);
      }
      ctx.storage.set(slot + ":activity:" + id, view.ActId);
      nextPoll = nextRefresh = 0;
      show("已识别活动 " + view.ActId + "。请使用本活动的入队凭据。");
    }
    return view.ActId;
  }

  function nativeState(act) {
    if (!manager && act) {
      const type = ctx.game.getClass?.("Invite2CodeWin");
      const getter = type && Object.getOwnPropertyDescriptor(type.prototype, "mgr")?.get;
      if (getter) manager = getter.call(type.prototype);
    }
    if (!manager || !act) {
      show("请打开一次「活动 → 周年臻礼 → 绑定用户」。");
      return;
    }
    const gameConfig = manager.GetConfig(act);
    if (!manager.IsBatchConfigLoaded() || !gameConfig) {
      if (Date.now() >= nextRefresh) {
        nextRefresh = Date.now() + 30_000;
        manager.RequestConfig(0);
      }
      show("等游戏载入活动配置。");
      return;
    }
    if (gameConfig.dailyBindLimit !== 3 || !manager.IsOpen(act) || !manager.IsInTime(act)) {
      show("当前活动不可绑定。");
      return;
    }
    const code = manager.GetCode(act);
    const used = manager.GetDailyBindUsed(act);
    if (!codePattern.test(code) || !Number.isInteger(used) || used < 0) {
      if (Date.now() >= nextRefresh) {
        nextRefresh = Date.now() + 30_000;
        if (codePattern.test(code)) manager.RequestProgress(act);
        else manager.RequestCode(act);
      }
      show("等游戏返回绑定码和今日次数。");
      return;
    }
    return { act, code, remaining: Math.max(0, 3 - used), used };
  }

  async function exchange(origin, payload, { keepalive = false, signal } = {}) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await ctx.window.fetch(origin + "/v5/invite-bind", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit",
        referrerPolicy: "no-referrer", redirect: "error", cache: "no-store",
        body: JSON.stringify(payload), signal: controller.signal, keepalive,
      });
      if (response.status === 409) throw new Error("这笔互助任务与当前账号或操作不匹配。");
      if (response.status === 404) throw new Error("此地址还没有部署自动互绑服务。");
      if (response.status === 403 || response.status === 503) {
        throw new Error("入队凭据未获服务确认。");
      }
      if (!response.ok) throw new Error("互绑服务暂不可用（" + response.status + "）。");
      const value = await response.json();
      if (value?.ok !== true) throw new Error("互绑服务没有返回可用数据。");
      return value;
    } catch (error) {
      if (error instanceof TypeError || error?.name === "AbortError") {
        throw new Error("连不上互绑服务，请检查服务地址和网络。");
      }
      throw error;
    } finally {
      signal?.removeEventListener("abort", abort);
      clearTimeout(timer);
    }
  }

  function waitForBindReply(game, act, code) {
    return new Promise((resolve) => {
      const caller = {};
      let timer;
      function finish() {
        clearTimeout(timer);
        game.off("INVITE2_BIND_RESULT", caller, onResult);
        ctx.scope.signal.removeEventListener("abort", stopped);
        resolve();
      }
      function stopped() { finish(); }
      function onResult(activity) {
        if (activity === act) finish();
      }
      timer = setTimeout(stopped, 17_000);
      game.on("INVITE2_BIND_RESULT", caller, onResult);
      ctx.scope.signal.addEventListener("abort", stopped, { once: true });
      try {
        game.RequestBind(act, code);
        if (!game.IsBusy(act)) finish();
      } catch {
        finish();
      }
    });
  }

  function report(pending, key) {
    return exchange(pending.origin, {
      op: "report", act: pending.act, code: pending.mine, key,
      generation: pending.generation, pair: pending.pair, result: pending.result || "unknown",
    });
  }

  function cancel(pending, key) {
    return exchange(pending.origin, {
      op: "cancel", act: pending.act, code: pending.mine, key,
      generation: pending.generation, pair: pending.pair,
    });
  }

  const totalsFrom = ({given, received, owed}) => ({given, received, owed});
  const validTask = (target, pair, mine) => typeof target === "string" && codePattern.test(target) &&
    target.toUpperCase() !== mine.toUpperCase() && typeof pair === "string" && pairPattern.test(pair);

  async function cycle(id, act) {
    if (!current(id)) return;
    let config = read(id, act);
    if (config.pending) {
      if (config.pending.op === "cancel") {
        await cancel(config.pending, config.key);
        save(id, act, { pending: null });
      } else {
        const result = config.pending.result || "unknown";
        const uncertain = result === "unknown";
        if (uncertain) save(id, act, { enabled: false, review: true });
        const receipt = await report({ ...config.pending, result }, config.key);
        save(id, act, { pending: null, unresolved: uncertain ? config.pending : null, totals: totalsFrom(receipt) });
      }
      config = read(id, act);
    }
    if (!current(id)) return;
    if (!config.enabled || !Number.isSafeInteger(config.generation) || config.generation < 1) {
      show(config.review ? "上一笔绑定结果待确认。请看游戏里的绑定记录，再重新开启。" : "自动互绑已关闭。");
      return;
    }
    if (ctx.document.hidden || ctx.game.isInGame?.() || ctx.game.getSnapshot?.()?.inGame) {
      show("回到游戏大厅并保持页面可见后继续。");
      return;
    }
    const state = nativeState(act);
    if (!state) return;
    const { code, remaining, used } = state;
    const game = manager;
    const origin = originOf(config.origin);
    if (!origin) return show("请保存共同使用的 HTTPS 互绑服务地址。");
    const { key, generation } = config;
    const request = new AbortController();
    const abort = () => request.abort();
    activePoll = { id, act, generation, abort };
    ctx.scope.signal.addEventListener("abort", abort, { once: true });
    let match;
    try {
      save(id, act, { lease: { origin, act, code, key, generation } });
      match = await exchange(origin, { op: "poll", act, code, key, remaining, generation },
        { signal: request.signal });
    } finally {
      activePoll = undefined;
      ctx.scope.signal.removeEventListener("abort", abort);
    }
    if (!stillEnabled(id, act, generation) || read(id, act).origin !== origin) return;
    if (match.state === "stale") return;
    if (!statuses.has(match.state)) throw new Error("互绑服务返回了未知状态。");
    const totals = totalsFrom(match);
    if (!Object.values(totals).every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error("互助次数无效。");
    save(id, act, { totals });
    if (match.state === "review") {
      const task = match.task;
      if (!validTask(task?.target, task?.pair, code) ||
          !Number.isSafeInteger(task.generation) || task.generation < 1) {
        throw new Error("服务没有提供待核实任务，请联系组织者。");
      }
      save(id, act, { enabled: false, review: true, unresolved: {
        origin, act, mine: code, target: task.target, pair: task.pair, generation: task.generation,
      } });
      leave(id, act, generation);
      show("已找回待核实任务，请核对游戏绑定记录。");
      return;
    }
    if (match.state !== "matched" || remaining === 0) {
      const status = remaining === 0 || match.state === "full" ?
        "今天的 3 次绑定已用完。" : "等待互助队列分配任务。";
      show(`今日已绑 ${used}/3。 ${status}`);
      return;
    }
    if (!validTask(match.code, match.pair, code)) {
      throw new Error("互绑服务返回的对象无效。");
    }

    const ready = () => stillEnabled(id, act, generation) && !ctx.document.hidden && !ctx.game.isInGame?.() &&
      !ctx.game.getSnapshot?.()?.inGame && (captureWindow()?.ActId ?? act) === act &&
      game.IsOpen(act) && game.IsInTime(act) && game.GetCode(act) === code &&
      !game.IsBusy(act) && !game.isArchiveRequestActive() && game.GetDailyBindUsed(act) === used;
    const pending = { origin, act, mine: code, target: match.code, pair: match.pair, generation };
    save(id, act, { pending: { ...pending, op: "cancel" } });
    const release = async () => {
      await cancel(pending, key);
      save(id, act, { pending: null });
    };
    if (!ready()) return release();
    const claimDeadline = Date.now() + 25_000;
    const claim = await exchange(origin, { op: "claim", act, code, key, generation, pair: match.pair });
    if (claim.state !== "claimed" || !ready()) return release();
    const before = await findBoundTarget(game, act, match.code, ctx.scope.signal);
    if (!ready() || Date.now() >= claimDeadline) return release();
    if (before === true) {
      show("游戏记录里已有该目标，已释放任务。");
      return release();
    }
    save(id, act, { pending, review: true });
    show("已分配互助任务，等待核对游戏记录。");
    await waitForBindReply(game, act, match.code);
    const after = current(id) && before === false ?
      await findBoundTarget(game, act, match.code, ctx.scope.signal) : null;
    const outcome = after === true && current(id) ? "ok" : "unknown";
    save(id, act, { pending: { ...pending, result: outcome }, review: outcome === "unknown",
      ...(outcome === "unknown" ? { enabled: false } : {}) });
    if (outcome === "unknown") leave(id, act, generation);
    show(outcome === "ok" ? "游戏已确认贡献，等待队列分配补绑。" :
      "未能核实目标码的绑定结果，自动互绑已暂停。");
    const receipt = await report({ ...pending, result: outcome }, key);
    save(id, act, { pending: null, unresolved: outcome === "unknown" ? pending : null, totals: totalsFrom(receipt) });
  }

  function tick() {
    const id = account();
    if (running || ctx.scope.signal.aborted) return;
    if (!id) return show("请先登录三国杀 OL。");
    const act = selectActivity(id);
    if (!act || Date.now() < nextPoll) return;
    const config = read(id, act);
    if (!config.enabled && !config.pending) return;
    running = true;
    const { generation } = config;
    nextPoll = Date.now() + 18_000;
    const run = () => cycle(id, act);
    const locks = ctx.window.navigator?.locks;
    const task = locks ? locks.request("sgs-toolbox-invite-bind:" + id, { ifAvailable: true },
      (lock) => lock && run()) : run();
    Promise.resolve(task).catch(error => {
      if (current(id) && selected(id) === act) show(error.message || "自动互绑暂时不可用。");
    })
      .finally(() => { running = false; });
  }

  function leave(id, act, generation) {
    if (activePoll?.id === id && activePoll.act === act && activePoll.generation === generation) activePoll.abort();
    const last = read(id, act).lease;
    if (last?.origin && last.generation === generation) {
      const { origin, act, code, key } = last;
      exchange(origin, { op: "leave", act, code, key, generation }, { keepalive: true }).catch(() => {});
    }
  }

  ctx.scope.interval(tick, 3000);
  return function renderAutomatic(container) {
    const doc = ctx.document;
    const panel = doc.createElement("section");
    panel.style.cssText = "display:grid;gap:8px;padding:8px 0;margin-bottom:12px;border-bottom:1px solid var(--sgs-border, #655b42)";
    const title = doc.createElement("strong");
    title.textContent = "私有队列";
    const description = doc.createElement("p");
    description.textContent = "加入后，工具箱会向你填写的服务发送绑定码、专用入队凭据和任务结果，并使用游戏名额帮助其他玩家。队列优先帮助净贡献高的在线玩家，跨天累计。";
    const label = doc.createElement("label");
    label.textContent = "互绑服务地址";
    const input = doc.createElement("input");
    input.type = "url";
    input.spellcheck = false;
    input.autocomplete = "off";
    input.style.cssText = "display:block;width:100%;box-sizing:border-box;margin-top:5px";
    label.append(input);
    const credential = doc.createElement("input");
    credential.type = "password";
    credential.autocomplete = "off";
    const credentialLabel = doc.createElement("label");
    credentialLabel.textContent = "本活动的入队凭据";
    credentialLabel.append(credential);
    const summary = doc.createElement("p");
    const button = doc.createElement("button");
    button.type = "button";
    const status = doc.createElement("p");
    status.setAttribute("aria-live", "polite");
    const reconcile = doc.createElement("div");
    const explanation = doc.createElement("p");
    const confirm = doc.createElement("button");
    const reject = doc.createElement("button");
    confirm.textContent = "已核实游戏绑定成功";
    reject.textContent = "已核实该目标未绑定";
    reconcile.append(explanation, confirm, reject);
    let checking = false;
    async function resolveResult(result) {
      const id = account();
      const act = selected(id);
      const config = read(id, act);
      if (!config.unresolved || checking) return;
      checking = true;
      try {
        const receipt = await report({ ...config.unresolved, result }, config.key);
        save(id, act, { unresolved: null, review: false, totals: totalsFrom(receipt) });
        if (current(id) && selected(id) === act) show("已保存核实结果，可以重新开启互助。");
      } catch (error) { show(error.message); }
      finally { checking = false; refresh(); }
    }
    const resolvedOk = () => resolveResult("ok");
    const resolvedRejected = () => resolveResult("rejected");
    confirm.addEventListener("click", resolvedOk);
    reject.addEventListener("click", resolvedRejected);
    statusNode = status;
    let shownAccount;
    let shownActivity;
    function refresh() {
      const id = account();
      const act = selected(id);
      const config = read(id, act);
      if (id !== shownAccount || act !== shownActivity) {
        shownAccount = id;
        shownActivity = act;
        input.value = config.origin || defaultPool;
        credential.value = config.key || "";
      }
      const totals = config.totals;
      summary.textContent = totals ? `已贡献 ${totals.given} · 已收到 ${totals.received} · 待补绑 ${totals.owed}` : "等待服务确认互助记录。";
      credential.disabled = !id || !!config.enabled;
      input.disabled = !id || !!config.enabled;
      reconcile.hidden = !config.unresolved;
      explanation.textContent = config.unresolved ?
        "请在活动 " + act + " 的「我绑定的」记录里核实本次对 " + config.unresolved.target + " 的绑定。无法核实时请保留待核实。" : "";
      confirm.disabled = reject.disabled = checking;
      button.disabled = !id || !!config.unresolved;
      button.textContent = config.enabled ? "关闭自动互绑" : "同意共享绑定码并开启";
      const text = id ? message || "自动互绑已关闭。" : "请先登录三国杀 OL。";
      if (status.textContent !== text) status.textContent = text;
    }
    const toggle = () => {
      const id = account();
      if (!id) return;
      const act = selectActivity(id);
      if (!act) return show("请先打开本次活动的「绑定用户」窗口。");
      if (shownActivity && shownActivity !== act) { refresh(); return; }
      const config = read(id, act);
      if (config.enabled) {
        save(id, act, { enabled: false });
        leave(id, act, config.generation);
        show("自动互绑已关闭。");
      } else {
        const origin = originOf(input.value.trim());
        if (!origin) return show("请输入 HTTPS 服务地址，只填域名。");
        if (config.pending) return show("上一笔记录正在等待确认，请稍后。");
        const key = credential.value.trim();
        if (!/^[a-f0-9]{64}$/.test(key)) return show("请输入组织者单独发给你的入队凭据。");
        if (config.origin && config.origin !== origin && config.key === key) return show("更换服务地址时请使用该服务自己的凭据。");
        save(id, act, { enabled: true, origin, key, review: false, totals: config.origin === origin ? config.totals : null,
          generation: Math.max(Date.now(), (config.generation ?? 0) + 1) });
        show("正在连接活动和互绑服务。");
        nextPoll = nextRefresh = 0;
        tick();
      }
      refresh();
    };
    button.addEventListener("click", toggle);
    panel.append(title, description, label, credentialLabel, button, summary, status, reconcile);
    container.prepend(panel);
    refresh();
    const timer = setInterval(refresh, 800);
    return () => {
      clearInterval(timer);
      button.removeEventListener("click", toggle);
      confirm.removeEventListener("click", resolvedOk);
      reject.removeEventListener("click", resolvedRejected);
      if (statusNode === status) statusNode = undefined;
      panel.remove();
    };
  };
}
