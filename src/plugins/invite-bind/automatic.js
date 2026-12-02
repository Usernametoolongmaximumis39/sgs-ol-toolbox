export function createAutoInviteBind(ctx, defaultPool = "", { getOwnershipProof } = {}) {
  if (!getOwnershipProof) {
    return container => {
      const status = ctx.document.createElement("p");
      status.textContent = "自动互绑暂未开放。等待接入可验证的游戏绑定码归属，本地笔记可正常使用。";
      container.prepend(status);
      return () => status.remove();
    };
  }
  const codePattern = /^[A-Za-z0-9]{8}$/;
  const pairPattern = /^[a-f0-9-]{36}$/;
  const slot = "auto-invite-bind-v2";
  const statuses = new Set(["waiting", "matched", "returning", "full"]);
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
  const read = (id) => ctx.storage.get(slot + ":" + id, {}) || {};
  const save = (id, values) => ctx.storage.set(slot + ":" + id, { ...read(id), ...values });
  const current = (id) => !ctx.scope.signal.aborted && account() === id;
  const stillEnabled = (id, generation) => {
    const saved = read(id);
    return current(id) && saved.enabled && saved.generation === generation;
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
  function nativeState(id, config) {
    if (cachedAccount !== id) {
      cachedAccount = id;
      manager = undefined;
    }
    if (!manager || !config.act) {
      const view = captureWindow();
      if (view && (!config.act || view.ActId === config.act)) {
        manager = view.mgr;
        if (!config.act) save(id, { act: view.ActId });
        config = read(id);
      }
    }
    if (!manager && config.act) {
      const type = ctx.game.getClass("Invite2CodeWin");
      const getter = type && Object.getOwnPropertyDescriptor(type.prototype, "mgr")?.get;
      if (getter) manager = getter.call(type.prototype);
    }
    if (!manager || !config.act) {
      show("请打开一次「活动 → 周年臻礼 → 绑定用户」。");
      return;
    }
    const act = config.act;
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
      const response = await ctx.window.fetch(origin + "/v3/invite-bind", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit",
        referrerPolicy: "no-referrer", redirect: "error", cache: "no-store",
        body: JSON.stringify(payload), signal: controller.signal, keepalive,
      });
      if (response.status === 409) throw new Error("这个绑定码由另一份工具箱注册。请在原来的浏览器继续。");
      if (response.status === 404) throw new Error("此地址还没有部署自动互绑服务。");
      if (response.status === 403 || response.status === 503) {
        throw new Error("绑定码归属未能验证，无法加入码池。");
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

  function sendBind(id, act, code) {
    return new Promise((resolve) => {
      const game = manager;
      const caller = {};
      let timer;
      function finish(value) {
        clearTimeout(timer);
        game.off("INVITE2_BIND_RESULT", caller, onResult);
        ctx.scope.signal.removeEventListener("abort", stopped);
        resolve(value);
      }
      function stopped() { finish(-1); }
      function onResult(activity, result) {
        if (activity === act) finish(current(id) ? result : -1);
      }
      timer = setTimeout(stopped, 17_000);
      game.on("INVITE2_BIND_RESULT", caller, onResult);
      ctx.scope.signal.addEventListener("abort", stopped, { once: true });
      try {
        game.RequestBind(act, code);
        if (!game.IsBusy(act)) finish(-1);
      } catch {
        finish(-1);
      }
    });
  }

  function report(pending, key) {
    return exchange(pending.origin, {
      op: "report", act: pending.act, code: pending.mine, key,
      generation: pending.generation, pair: pending.pair, result: pending.result || "unknown",
    });
  }

  async function cycle(id) {
    if (!current(id)) return;
    let config = read(id);
    if (config.pending) {
      const uncertain = !config.pending.result || config.pending.result === "unknown";
      if (uncertain) save(id, { enabled: false, review: true });
      await report(config.pending, config.key);
      save(id, { pending: null });
      config = read(id);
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
    const state = nativeState(id, config);
    if (!state) return;
    const { act, code, remaining, used } = state;
    const origin = originOf(config.origin);
    if (!origin) return show("请保存共同使用的 HTTPS 互绑服务地址。");
    if (!config.key) {
      const key = Array.from(ctx.window.crypto.getRandomValues(new Uint8Array(32)), byte =>
        byte.toString(16).padStart(2, "0")).join("");
      save(id, { key });
      config = read(id);
    }
    const { key, generation } = config;
    const request = new AbortController();
    const abort = () => request.abort();
    activePoll = { id, generation, abort };
    ctx.scope.signal.addEventListener("abort", abort, { once: true });
    let match;
    try {
      const proof = await getOwnershipProof({ act, code, key, generation, signal: request.signal });
      if (!stillEnabled(id, generation)) return;
      if (typeof proof !== "string" || !proof) return show("绑定码归属未能验证，无法加入码池。");
      save(id, { lease: { origin, act, code, key, generation } });
      match = await exchange(origin, { op: "poll", act, code, key, remaining, generation, proof },
        { signal: request.signal });
    } finally {
      activePoll = undefined;
      ctx.scope.signal.removeEventListener("abort", abort);
    }
    if (!stillEnabled(id, generation)) return;
    const latest = read(id);
    if (!latest.enabled || latest.origin !== origin || latest.act !== act) return;
    if (match.state === "stale") return;
    if (!statuses.has(match.state)) throw new Error("互绑服务返回了未知状态。");
    if (match.state !== "matched" || remaining === 0) {
      const status = match.state === "returning" ? "等待对方回绑。" :
        remaining === 0 ? "今天的 3 次绑定已用完。" : "等待其他已开启自动互绑的工具箱用户。";
      show(`今日已绑 ${used}/3。 ${status}`);
      return;
    }
    if (typeof match.code !== "string" || !codePattern.test(match.code) ||
        match.code.toUpperCase() === code.toUpperCase() ||
        typeof match.pair !== "string" || !pairPattern.test(match.pair)) {
      throw new Error("互绑服务返回的对象无效。");
    }

    // The page or the game quota can change during the network request.
    if (ctx.document.hidden || ctx.game.isInGame?.() || ctx.game.getSnapshot?.()?.inGame || !manager.IsOpen(act) ||
        !manager.IsInTime(act) || manager.GetCode(act) !== code ||
        manager.IsBusy(act) || manager.isArchiveRequestActive() ||
        manager.GetDailyBindUsed(act) !== used) return;
    const pending = { origin, act, mine: code, pair: match.pair, result: "", generation };
    save(id, { pending, review: true });
    show("已配对，等游戏确认绑定。");
    const result = await sendBind(id, act, match.code);
    const outcome = result === 0 ? "ok" : result === -1 ? "unknown" : "rejected";
    save(id, { pending: { ...pending, result: outcome }, review: outcome === "unknown",
      ...(outcome === "unknown" ? { enabled: false } : {}) });
    if (outcome === "unknown") leave(id, generation);
    show(outcome === "ok" ? "游戏已确认绑定，等待对方回绑。" :
      outcome === "unknown" ? "上一笔绑定结果待确认，自动互绑已暂停。" :
        `游戏拒绝了本次绑定（${result}）。`);
    await report({ ...pending, result: outcome }, key);
    save(id, { pending: null });
  }

  function tick() {
    const id = account();
    if (running || ctx.scope.signal.aborted || Date.now() < nextPoll) return;
    if (!id) return show("请先登录三国杀 OL。");
    if (!read(id).enabled && !read(id).pending) {
      if (!read(id).review) show("自动互绑已关闭。");
      return;
    }
    running = true;
    const { generation } = read(id);
    nextPoll = Date.now() + 18_000;
    const run = () => cycle(id);
    const locks = ctx.window.navigator?.locks;
    const task = locks ? locks.request("sgs-toolbox-invite-bind:" + id, { ifAvailable: true },
      (lock) => lock && run()) : run();
    Promise.resolve(task).catch(error => {
      if (stillEnabled(id, generation)) show(error.message || "自动互绑暂时不可用。");
    })
      .finally(() => { running = false; });
  }

  function leave(id, generation) {
    if (activePoll?.id === id && activePoll.generation === generation) activePoll.abort();
    const last = read(id).lease;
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
    title.textContent = "自动互绑";
    const description = doc.createElement("p");
    description.textContent = "开启后，你的活动绑定码会发送到互绑服务。配对双方都在线时，工具箱会分别提交绑定，每天最多 3 次。";
    const label = doc.createElement("label");
    label.textContent = "互绑服务地址";
    const input = doc.createElement("input");
    input.type = "url";
    input.spellcheck = false;
    input.autocomplete = "off";
    input.style.cssText = "display:block;width:100%;box-sizing:border-box;margin-top:5px";
    label.append(input);
    const button = doc.createElement("button");
    button.type = "button";
    const status = doc.createElement("p");
    status.setAttribute("aria-live", "polite");
    statusNode = status;
    let shownAccount;
    function refresh() {
      const id = account();
      const config = read(id);
      if (id !== shownAccount) {
        shownAccount = id;
        input.value = config.origin || defaultPool;
      }
      input.disabled = !id || !!config.enabled;
      button.disabled = !id;
      button.textContent = config.enabled ? "关闭自动互绑" : "同意共享绑定码并开启";
      const text = id ? message || "自动互绑已关闭。" : "请先登录三国杀 OL。";
      if (status.textContent !== text) status.textContent = text;
    }
    button.addEventListener("click", () => {
      const id = account();
      if (!id) return;
      const config = read(id);
      if (config.enabled) {
        save(id, { enabled: false });
        leave(id, config.generation);
        show("自动互绑已关闭。");
      } else {
        const origin = originOf(input.value.trim());
        if (!origin) return show("请输入 HTTPS 服务地址，只填域名。");
        if (config.pending) return show("上一笔记录正在等待确认，请稍后。");
        save(id, { enabled: true, origin, review: false, generation: (config.generation ?? 0) + 1 });
        show("正在连接活动和互绑服务。");
        nextPoll = nextRefresh = 0;
        tick();
      }
      refresh();
    });
    panel.append(title, description, label, button, status);
    container.prepend(panel);
    refresh();
    const timer = setInterval(refresh, 800);
    return () => {
      clearInterval(timer);
      if (statusNode === status) statusNode = undefined;
      panel.remove();
    };
  };
}
