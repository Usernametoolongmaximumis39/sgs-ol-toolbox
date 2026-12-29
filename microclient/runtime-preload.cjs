"use strict";
var MicroclientRoomPlayPreload = (() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // microclient/room-play-ipc.cjs
  var require_room_play_ipc = __commonJS({
    "microclient/room-play-ipc.cjs"(exports, module) {
      "use strict";
      var channels = {
        state: "sgs-toolbox:room-play-state:v1",
        command: "sgs-toolbox:room-play-command:v1",
        view: "sgs-toolbox:room-play-view:v1",
        action: "sgs-toolbox:room-play-action:v1",
        result: "sgs-toolbox:room-play-result:v1"
      };
      module.exports = channels;
    }
  });

  // microclient/room-play-preload.cjs
  var require_room_play_preload = __commonJS({
    "microclient/room-play-preload.cjs"(exports, module) {
      var channels = require_room_play_ipc();
      function connect(win, { ipcRenderer, webFrame }) {
        var _a;
        if (!((_a = win.crypto) == null ? void 0 : _a.getRandomValues) || !win.addEventListener || !ipcRenderer.on) return;
        const origin = win.location.origin;
        const documentId = Array.from(win.crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
        const incoming = /* @__PURE__ */ new Set([channels.state, channels.command, channels.result]);
        const send = (type, data) => win.postMessage({ type, data }, origin);
        win.addEventListener("message", (event) => {
          const message = event.data;
          if (event.source !== win || event.origin !== origin || !incoming.has(message == null ? void 0 : message.type)) return;
          ipcRenderer.send(message.type, documentId, message.data);
        });
        for (const channel of [channels.view, channels.action]) {
          ipcRenderer.on(channel, (_, targetDocument, data) => {
            if (targetDocument === documentId) send(channel, data);
          });
        }
        webFrame.executeJavaScript('(() => {\n  var __create = Object.create;\n  var __defProp = Object.defineProperty;\n  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;\n  var __getOwnPropNames = Object.getOwnPropertyNames;\n  var __getProtoOf = Object.getPrototypeOf;\n  var __hasOwnProp = Object.prototype.hasOwnProperty;\n  var __commonJS = (cb, mod) => function __require() {\n    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;\n  };\n  var __copyProps = (to, from, except, desc) => {\n    if (from && typeof from === "object" || typeof from === "function") {\n      for (let key of __getOwnPropNames(from))\n        if (!__hasOwnProp.call(to, key) && key !== except)\n          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });\n    }\n    return to;\n  };\n  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(\n    // If the importer is in node compatibility mode or this is not an ESM\n    // file that has been converted to a CommonJS file using a Babel-\n    // compatible transform (i.e. "__esModule" has not been set), then set\n    // "default" to the CommonJS "module.exports" for node compatibility.\n    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,\n    mod\n  ));\n\n  // microclient/room-play-ipc.cjs\n  var require_room_play_ipc = __commonJS({\n    "microclient/room-play-ipc.cjs"(exports, module) {\n      "use strict";\n      var channels2 = {\n        state: "sgs-toolbox:room-play-state:v1",\n        command: "sgs-toolbox:room-play-command:v1",\n        view: "sgs-toolbox:room-play-view:v1",\n        action: "sgs-toolbox:room-play-action:v1",\n        result: "sgs-toolbox:room-play-result:v1"\n      };\n      module.exports = channels2;\n    }\n  });\n\n  // src/core/seat.js\n  var read = (fn) => {\n    try {\n      return fn();\n    } catch {\n      return void 0;\n    }\n  };\n  function nativeSeat(ui) {\n    return read(() => ui.Seat) ?? read(() => ui.seat) ?? read(() => ui.cardContainer.Seat) ?? read(() => ui.cardContainer.seat) ?? null;\n  }\n  function nativeSeatId(ui) {\n    const seat = nativeSeat(ui);\n    for (const value of [\n      read(() => seat.index),\n      read(() => seat.Index),\n      read(() => seat.SeatID),\n      read(() => seat.ID),\n      read(() => ui.seatID),\n      read(() => ui.seatId)\n    ]) {\n      if (value === null || value === void 0 || value === "" || typeof value === "boolean") continue;\n      const id = Number(value);\n      if (Number.isInteger(id) && id >= 0 && id < 255) return id;\n    }\n    return void 0;\n  }\n\n  // src/shared/card-reveals.js\n  var REVEAL_OPACITY_LEVELS = Object.freeze([60, 80, 100]);\n  var REVEAL_COLUMN_LEVELS = Object.freeze([4, 5, 6, 7, 8]);\n  function canvasBounds(window2, laya) {\n    var _a, _b;\n    const rendered = (_a = laya == null ? void 0 : laya.Render) == null ? void 0 : _a.canvas;\n    const source = (rendered == null ? void 0 : rendered.source) ?? rendered;\n    const canvas = typeof (source == null ? void 0 : source.getBoundingClientRect) === "function" ? source : window2.document.getElementById("layaCanvas") ?? window2.document.querySelector("canvas");\n    return (_b = canvas == null ? void 0 : canvas.getBoundingClientRect) == null ? void 0 : _b.call(canvas);\n  }\n  function nativeAnchor(window2, target, x = 0, y = 0, bounds = canvasBounds) {\n    if (!target || target.destroyed || target.visible === false || target._visible === false || typeof target.localToGlobal !== "function") return null;\n    try {\n      const ancestors = /* @__PURE__ */ new Set();\n      for (let node = target; node; node = node.parent) {\n        if (ancestors.has(node) || ancestors.size >= 64 || node.destroyed || node.visible === false || node._visible === false) return null;\n        ancestors.add(node);\n      }\n      const laya = window2.Laya ?? window2.laya;\n      const point = (laya == null ? void 0 : laya.Point) ? new laya.Point(x, y) : { x, y };\n      const global = target.localToGlobal(point, true) ?? point;\n      const stage = laya == null ? void 0 : laya.stage;\n      const rect = bounds(window2, laya);\n      if (!(rect == null ? void 0 : rect.width) || !(rect == null ? void 0 : rect.height) || !Number.isFinite(global.x) || !Number.isFinite(global.y)) return null;\n      const width = Number(stage == null ? void 0 : stage.width) || rect.width, height = Number(stage == null ? void 0 : stage.height) || rect.height;\n      return { x: rect.left + global.x * rect.width / width, y: rect.top + global.y * rect.height / height };\n    } catch {\n      return null;\n    }\n  }\n  var canvasTurn = (window2) => {\n    var _a, _b;\n    return ((Number((_b = (_a = window2.Laya ?? window2.laya) == null ? void 0 : _a.stage) == null ? void 0 : _b.canvasDegree) || 0) % 360 + 360) % 360;\n  };\n  function nativeBox(window2, node, x = 0, y = 0, width = node == null ? void 0 : node.width, height = node == null ? void 0 : node.height) {\n    if (!(width > 0 && height > 0)) return null;\n    const corners = [[x, y], [x + width, y], [x, y + height], [x + width, y + height]].map(([px, py]) => nativeAnchor(window2, node, px, py));\n    if (corners.some((point) => !point)) return null;\n    const turn = canvasTurn(window2);\n    if (turn) {\n      const rect = canvasBounds(window2, window2.Laya ?? window2.laya);\n      if (!((rect == null ? void 0 : rect.width) > 0 && rect.height > 0)) return null;\n      for (const point of corners) {\n        const u = (point.x - rect.left) / rect.width, v = (point.y - rect.top) / rect.height;\n        if (turn === 90) Object.assign(point, { x: rect.right - v * rect.width, y: rect.top + u * rect.height });\n        else if (turn === 270) Object.assign(point, { x: rect.left + v * rect.width, y: rect.bottom - u * rect.height });\n        else if (turn === 180) Object.assign(point, { x: rect.right - u * rect.width, y: rect.bottom - v * rect.height });\n      }\n    }\n    return {\n      left: Math.min(...corners.map((point) => point.x)),\n      right: Math.max(...corners.map((point) => point.x)),\n      top: Math.min(...corners.map((point) => point.y)),\n      bottom: Math.max(...corners.map((point) => point.y))\n    };\n  }\n\n  // src/shared/safe-read.js\n  var read2 = (fn) => {\n    try {\n      return fn();\n    } catch {\n      return void 0;\n    }\n  };\n\n  // src/shared/native-manager.js\n  function findNativeListenerOwner(proxy, events, accepts) {\n    for (const event of events) {\n      const handlers = read2(() => proxy._events[event]);\n      for (const handler of Array.isArray(handlers) ? handlers.slice(0, 32) : [handlers]) {\n        const caller = read2(() => handler.caller);\n        if (accepts(caller)) return caller;\n      }\n    }\n    return null;\n  }\n\n  // microclient/room-play-lobby.js\n  var playerId = (value) => /^[1-9]\\d{0,19}$/.test(String(value)) ? String(value) : "";\n  var sceneName = (scene) => (scene == null ? void 0 : scene.SceneName) ?? (scene == null ? void 0 : scene.sceneName) ?? (scene == null ? void 0 : scene.name);\n  var RANK_LOBBIES = ["NewPaiWeiScene", "PaiWeiScene", "MatchServerPaiWeiScene"];\n  var RANK_MODES = [27, 113, 132, 133, 300, 301];\n  var FRIEND_ROOM_GROUP = 11;\n  function rankMode(gc, scene, table) {\n    if ((gc == null ? void 0 : gc.IsOldFriendRoom) || Math.floor(table / 1e8) === FRIEND_ROOM_GROUP) return false;\n    return RANK_LOBBIES.includes(sceneName(scene)) || !!((gc == null ? void 0 : gc.IsTianTiNotCross) || (gc == null ? void 0 : gc.IsHappy2v2TianTi) || (gc == null ? void 0 : gc.IsPaiWeiTianTi)) || RANK_MODES.includes(Math.floor(table / 1e5) % 1e3);\n  }\n  var resultWindows = [\n    ["GameMvpWindow", ["laterClose", "CloseWindow"]],\n    ["GameResultWindow", ["laterClose", "LaterClose"]],\n    ["TTResultWindow", ["laterClose", "LaterClose"]]\n  ];\n  function mounted(node) {\n    return !!(node == null ? void 0 : node.parent) && node.visible !== false && !node.destroyed;\n  }\n  function available(button2) {\n    const parent = (node) => node.parentContainer ?? node.parent ?? node.render;\n    if (!button2 || !parent(button2) || button2.enabled === false || button2._enabled === false || button2.disabled || button2.gray || button2.Gray) return false;\n    for (let node = button2, depth = 0; node && depth < 32; node = parent(node), depth++) {\n      if (node.visible === false || node.renderVisible === false || node.destroyed) return false;\n    }\n    return true;\n  }\n  function mulliganButton(windows, top, seat, getCount) {\n    const ask = read2(() => windows.GetInstanceWindow("ShouQiKaAskWindow"));\n    const build = read2(() => windows.GetInstanceWindow("CardBuildWindow"));\n    const eligible = (node) => mounted(node) && !node.isClosing && !node.closeing && (!top || top === node || top.modal !== true);\n    const useAsk = eligible(ask) && (ask.selfSeat ?? seat) === seat && seat.HandCardCount > 0 && Number.isInteger(Number(ask.reqUseTimes)) && Number(ask.reqUseTimes) < Number(ask.maxUseTimes);\n    const useBuild = !useAsk && eligible(build) && build.cantOperate === false;\n    const button2 = useAsk ? ask.useBtn : useBuild ? build.btnShouQi : null;\n    if (!available(button2) || button2.keepGray === true || !(button2.enabled === true || button2._enabled === true) || typeof button2.event !== "function") return null;\n    const count = getCount();\n    if (Number.isSafeInteger(count)) return count > 0 ? button2 : null;\n    const label = useAsk ? ask.disSQKLabel : build.txtShouQi;\n    const text = String((label == null ? void 0 : label.innerHTML) || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ");\n    const remaining = /(?:\u5269\u4F59\u624B\u6C14\u5361|\u624B\u6C14\u5361\u5269\u4F59|\u5269\u4F59)\\s*[\uFF1A:]\\s*(\\d+)/.exec(text);\n    return Number(remaining == null ? void 0 : remaining[1]) > 0 ? button2 : null;\n  }\n  function windowManager(dispatcher) {\n    return findNativeListenerOwner(dispatcher, ["HIDE_WINDOW"], (value) => value && "CurrentGameWindow" in value);\n  }\n  function roomControls(scene, windows, roomModel) {\n    var _a;\n    const main = scene == null ? void 0 : scene.startUI;\n    if (main == null ? void 0 : main.rc) return { model: main.rc, start: main };\n    const name = sceneName(scene);\n    if (name === "OfflineMatchTableScene" && roomModel && ((_a = scene.mainView) == null ? void 0 : _a.btnReady)) {\n      return { model: roomModel, start: scene.mainView };\n    }\n    if (name !== "TableScene") return null;\n    const current = read2(() => windows.GetInstanceWindow("RoomTableWindow")) ?? (windows == null ? void 0 : windows.CurrentGameWindow);\n    return scene.rc ? { model: scene.rc, start: mounted(current) && current.rc === scene.rc ? current : null } : null;\n  }\n  function tableRoster(model) {\n    var _a;\n    const roster = [];\n    (_a = model == null ? void 0 : model.TabbleSeatInfos) == null ? void 0 : _a.forEach((_, seat) => {\n      const i = Number(seat == null ? void 0 : seat.SeatID);\n      if (Number.isInteger(i) && i >= 0 && i < 32) roster[i] = playerId(seat.ClientId);\n    });\n    return roster;\n  }\n  function tableReady(room, account, top) {\n    var _a, _b;\n    const { model, start } = room;\n    const master = playerId((_a = model.TableSimpleInfo) == null ? void 0 : _a.MasterUserId);\n    const mine = read2(() => model.GetTableSeatInfoByUserId(Number(account)));\n    const ready = mine == null ? void 0 : mine.IsReady;\n    const classic = start == null ? void 0 : start.currentBtnStatue;\n    const button2 = (start == null ? void 0 : start.readyBtn) ?? (start == null ? void 0 : start.btnReady);\n    const ownControlsVisible = !top || top === start || top.modal === false;\n    const canReady = !!master && master !== account && (mine == null ? void 0 : mine.IsMaster) !== true && ready === false && model.IsGameStart === false && ownControlsVisible && available(button2) && (classic ?? (start == null ? void 0 : start.startBtnStatus)) === (((_b = start == null ? void 0 : start.constructor) == null ? void 0 : _b.BTN_TYPE_READY) ?? 2);\n    return { master, ready, button: canReady ? button2 : null, kind: "ready", press: () => {\n      if (typeof button2.onClick === "function" && (button2.IsFlatButton === true || typeof button2.event !== "function")) {\n        button2.onClick();\n        return true;\n      }\n      if (typeof button2.event === "function") return button2.event("click", button2) !== false;\n      return false;\n    } };\n  }\n  function duoTeam(scene, proxy, account) {\n    var _a, _b;\n    const inLobby = RANK_LOBBIES.includes(sceneName(scene));\n    const team = read2(() => scene.tmManager) ?? read2(() => scene.mainUI.tmManager) ?? findNativeListenerOwner(\n      proxy,\n      ["MsgRankTeamJoinRep", "MsgRankTeamPrepareNtf"],\n      (value) => typeof (value == null ? void 0 : value.SendTTrankReady) === "function"\n    );\n    const id = playerId(team == null ? void 0 : team.TeamID);\n    const members = (_b = (_a = team == null ? void 0 : team.UserTeamInfo) == null ? void 0 : _a.TeamUserInfos) == null ? void 0 : _b.map((row) => playerId(row.userID));\n    if (!id || (members == null ? void 0 : members.length) !== 2 || !members.every(Boolean) || members[0] === members[1] || !members.includes(account)) return null;\n    const leader = playerId(team.UserTeamInfo.LeaderUserID);\n    return leader && members.includes(leader) ? { id, members: members.sort(), leader, model: team, inLobby } : null;\n  }\n  function teamReady(team, scene, account, top) {\n    var _a, _b, _c, _d, _e;\n    const { model, leader } = team;\n    const ready = model.IsSelfReady;\n    const matching = scene.IsMatchIng === true || scene.isMatching === true || ((_a = scene.ttManager) == null ? void 0 : _a.IsMatching) === true || ((_c = (_b = scene.mainUI) == null ? void 0 : _b.ttManager) == null ? void 0 : _c.IsMatching) === true;\n    const button2 = ((_d = scene.mainUI) == null ? void 0 : _d.startBtn) ?? ((_e = scene.mainUI) == null ? void 0 : _e.startbtn) ?? scene.startBtn;\n    const captain = leader === account;\n    const activeButton = !top && !matching && available(button2) && (captain ? model.CanStart === true : ready === false);\n    return { ready, matching, button: activeButton ? button2 : null, kind: captain ? "match" : "ready", press: () => {\n      if (captain || typeof model.SendTTrankReady !== "function") return false;\n      model.SendTTrankReady();\n      return true;\n    } };\n  }\n  function resultControl(windows, top) {\n    for (const [name, methods] of resultWindows) {\n      const node = read2(() => windows.GetInstanceWindow(name));\n      if (!mounted(node) || top && top !== node && top.modal !== false || !node.gameResult || node.loading || node.isClosing || node.closeing) continue;\n      const method = methods.find((key) => typeof node[key] === "function");\n      if (method) return { name, node, method };\n    }\n    return null;\n  }\n\n  // microclient/room-play-native.js\n  var WUXIE = 13;\n  var HAND_REFRESH_GOODS_GROUP = 1003;\n  var GOODS_EVENTS = ["CcUserUsingGoodsRep", "DbsCcMovegoodsRep", "ClientUserDataCounterNtf", "DbsCcUserGoodslistRep"];\n  var READ_ONLY_WINDOWS = ["CheckSeatCardWindow", "QuanYuWindow"];\n  var PINDIAN_DISPLAY_WINDOWS = ["PinDianWindow", "PinDianMultiWindow"];\n  var CORE = Symbol.for("sgs.ol.toolbox.core");\n  var list = (value) => Array.isArray(value) ? value : [];\n  var skillId = (skill) => Number((skill == null ? void 0 : skill.SkillId) ?? (skill == null ? void 0 : skill.ID));\n  var enabled = (node) => !!node && node.visible !== false && !node.destroyed && !node.disabled && (node.enabled === true || node._enabled === true);\n  var visible = (node) => !!node && node.visible === true && !node.destroyed;\n  function cardInfo(ui) {\n    const card = ui.Card;\n    if (!card || card.IsVirtualCard || skillId(card.FirstSkill) && skillId(card.FirstSkill) !== WUXIE || Number(card.FirstIndexSkillID ?? card.FirstSkillId) !== WUXIE || !visible(ui) || !(ui.Activated ?? ui.activated) && !(ui.Selected ?? ui.selected) || typeof ui.setSelected !== "function") return null;\n    const info = { id: Number(card.CardId), suit: Number(card.FlowerOnSeat), rank: Number(card.CardNumber) };\n    if (!(info.id > 0 && info.id < 65535 && [1, 2, 3, 4].includes(info.suit) && info.rank >= 1 && info.rank <= 13)) return null;\n    return { ui, info };\n  }\n  function readPrompt(scene, self, seat, popup, inspecting) {\n    var _a, _b, _c;\n    const hand = self.CardContainer ?? self.cardContainer;\n    const bar = (_a = self.getButtonBar) == null ? void 0 : _a.call(self);\n    const selector = self.spellSelector;\n    const buttons = visible(bar) ? list(bar.btns) : [];\n    const choices = visible(selector) ? list(selector.btnList).filter(enabled) : [];\n    const ok = buttons.find((button2) => button2.name === "btnOK" && visible(button2));\n    const cancel = buttons.find((button2) => button2.name === "btnCancel" && enabled(button2));\n    const discard = buttons.find((button2) => button2.name === "btnDiscard" && visible(button2));\n    const cards = list((hand == null ? void 0 : hand.CardUis) ?? (hand == null ? void 0 : hand.cardUis));\n    const context = (hand == null ? void 0 : hand.SelectContext) ?? (hand == null ? void 0 : hand.selectCardContext);\n    const isPindian = (context == null ? void 0 : context.Purpose) === "pindian" && !!context.CardSelector && seat.IsCurrentPindianSeat === true;\n    const contextSkill = skillId(context == null ? void 0 : context.Skill);\n    const selectorSkill = skillId(selector == null ? void 0 : selector.spell);\n    const isChoice = choices.length > 0;\n    const isBar = !!(ok || cancel || discard) && typeof bar.Button_Click === "function";\n    const localSelection = !!(context == null ? void 0 : context.CardSelector) && (inspecting || context.Purpose !== "deal") && context.Purpose !== "pindian" && !hand.isClear && (!hand.seat || hand.seat === seat) && (!seat.CurrentCardSelector || seat.CurrentCardSelector === context.CardSelector) && (hand.AreChoosingCard === true || inspecting && hand.AreChoosingCard !== false) && typeof context.SelectResultCallback === "function";\n    const covered = !isBar && !isChoice && (localSelection || inspecting && list(bar == null ? void 0 : bar.resultFuncs).some((fn) => typeof fn === "function") && typeof bar.buttonEnabledFunc === "function");\n    if (!isChoice && !isBar && !isPindian && !covered && !popup) return null;\n    const choiceSkillIds = choices.map((button2) => {\n      var _a2, _b2, _c2, _d;\n      const trigger = (_b2 = (_a2 = button2.Data ?? button2.data) == null ? void 0 : _a2.callBackParams) == null ? void 0 : _b2[0];\n      return Number(((_c2 = trigger == null ? void 0 : trigger.Spell) == null ? void 0 : _c2.ID) ?? (trigger == null ? void 0 : trigger.SpellId) ?? ((_d = trigger == null ? void 0 : trigger.FirstTriggerParam) == null ? void 0 : _d.SpellId));\n    }).filter((value) => value > 0);\n    const containsWuxie = choiceSkillIds.includes(WUXIE);\n    const isWuxie = isChoice && (selectorSkill === WUXIE || containsWuxie) || (isBar || covered) && (contextSkill === WUXIE || Number(context == null ? void 0 : context.SpecifySkillId) === WUXIE || skillId((_b = context == null ? void 0 : context.CardSelector) == null ? void 0 : _b.AttackSkill) === WUXIE);\n    const selectorCancel = isWuxie && isChoice && typeof selector.btnClick === "function" && (selectorSkill === WUXIE || containsWuxie && choiceSkillIds.every((value) => value === WUXIE)) && choices.find((button2) => {\n      var _a2;\n      const data = button2.Data ?? button2.data;\n      return Number(data == null ? void 0 : data.sendData) === 255 || (data == null ? void 0 : data.label) === "\\u53D6\\u6D88" && ((_a2 = data.callBackParams) == null ? void 0 : _a2[0]) === null;\n    });\n    const equipment = list((hand == null ? void 0 : hand.EquipCardUis) ?? (hand == null ? void 0 : hand.equipCardUis));\n    const skill = isWuxie && (isChoice || !!popup || contextSkill > 0 && contextSkill !== WUXIE || list(self.activatedSkillItems ?? self.skillItems).some((item) => visible(item) && ((item.Activated ?? item.activated) || item.Selected)) || equipment.some((item) => visible(item) && (item.Activated ?? item.activated)));\n    return {\n      kind: isWuxie ? "wuxie" : "play",\n      isChoice,\n      isBar,\n      isPindian,\n      covered,\n      popup,\n      skill,\n      pass: isWuxie && !popup && (isChoice ? !!selectorCancel : !!cancel),\n      cards: isWuxie && isBar && !isChoice && !popup ? cards.map(cardInfo).filter(Boolean) : [],\n      refs: isChoice ? [selector, ...choices.map((button2) => button2.Data ?? button2.data ?? button2)] : isPindian || covered && localSelection ? [context, context.CardSelector, context.Skill, context.SpecifySkillId] : popup ? [popup] : [bar, bar == null ? void 0 : bar.resultFuncs, context, (_c = scene.seatContainer) == null ? void 0 : _c.selectContext],\n      hand: cards,\n      bar,\n      ok,\n      cancel,\n      context,\n      selector,\n      selectorCancel\n    };\n  }\n  function multiChoicePrompt(window2, seat) {\n    if (!visible(window2) || !window2.parent || window2.isClosing || window2.closeing || window2.seat !== seat || !window2.skill || skillId(window2.skill) === WUXIE || !list(window2.btnList).some(enabled)) return null;\n    return { kind: "play", isChoice: true, refs: [window2, window2.skill, window2.btnDatas], cards: [] };\n  }\n  function windowPrompt(window2, coordinated) {\n    return {\n      kind: "play",\n      isWindowChoice: true,\n      isChoice: coordinated,\n      refs: [window2, window2.TargetSeat, window2.Skill ?? window2.skill],\n      cards: []\n    };\n  }\n  function timedWindowPrompt(window2, seat, coordinated) {\n    if (!(window2 == null ? void 0 : window2.isFightWindow) || !window2.isActionClearWindow || window2.isClosing || window2.closeing || window2.countDownEnd || skillId(window2.Skill ?? window2.skill) === WUXIE || skillId(seat.LastAskSkill) === WUXIE) return null;\n    const timer2 = window2.countdownTimer;\n    if (!visible(timer2) || timer2.parent !== window2 || timer2.seat !== seat) return null;\n    if (!timer2.countTween && !(timer2.onReserveTime === true && timer2.reserveTime > 0 && visible(timer2.skeleton))) return null;\n    return windowPrompt(window2, coordinated);\n  }\n  function cardChoicePrompt(window2) {\n    if (!visible(window2) || !window2.parent || window2.isClosing || window2.closeing || skillId(window2.Skill) === WUXIE || typeof window2.onTouchCard !== "function") return null;\n    const canPick = [window2.handCardUis, window2.equipCardUis, window2.judgeCardUis, window2.regionCardUis].some((group) => list(group).some((card) => (card == null ? void 0 : card.CanBeSelected) === true && card.visible !== false && !card.destroyed));\n    const canConfirm = enabled(window2.confirm_btn) && typeof window2.confirmClick === "function";\n    if (!canPick && !canConfirm) return null;\n    return windowPrompt(window2, false);\n  }\n  function generalNames(seat) {\n    const rogue = read2(() => seat.RogueGeneralVo.GeneralName);\n    if (rogue && rogue === seat.GeneralName) return rogue;\n    const plain = typeof seat.GeneralNames === "string" ? seat.GeneralNames.split(",") : [];\n    const names = [seat.General, seat.General2].map((general, i) => {\n      const name = (general == null ? void 0 : general.CardName) || plain[i];\n      const prefix = general == null ? void 0 : general.TrueSpecifyName;\n      return name && prefix && !name.startsWith(prefix) ? prefix + name : name;\n    });\n    return names.filter(Boolean).join(" / ") || seat.GeneralName || "";\n  }\n  function battleRoster(models, views) {\n    const roster = [];\n    function record(seat, index) {\n      var _a, _b;\n      const account = playerId(((_a = seat == null ? void 0 : seat.PlayerInfo) == null ? void 0 : _a.ClientId) ?? ((_b = seat == null ? void 0 : seat.playerInfo) == null ? void 0 : _b.ClientId));\n      if (account && Number.isInteger(index) && index >= 0 && index < 32) roster[index] ??= account;\n    }\n    list(models).forEach((seat, index) => record(seat, Number((seat == null ? void 0 : seat.Index) ?? (seat == null ? void 0 : seat.index) ?? index)));\n    for (const ui of list(views)) record(nativeSeat(ui), nativeSeatId(ui));\n    return roster;\n  }\n  function createNativeRoomPlay(win2) {\n    let epoch = 0, serial = 0, battle, previous2, proxy, roomModel, goods, gameId = "", lastAction;\n    let mulliganRound = 0, pendingMulligan = 0;\n    let round, rounds = 0, buttons, manual, manualId = 0, gestureAt = -Infinity, autoReadyEpoch = 0, acting = false;\n    const settledWindows = /* @__PURE__ */ new WeakMap();\n    const owner = {};\n    function reset() {\n      gameId = "";\n      previous2 = battle = round = manual = null;\n      pendingMulligan = 0;\n    }\n    const nativeEvents = {\n      GsCModifyUserseatNtf: (packet) => {\n        const data = (packet == null ? void 0 : packet.Protocol) ?? packet;\n        if ((data == null ? void 0 : data.IsGameStart) === false) gameId = "";\n        else if ((data == null ? void 0 : data.IsGameStart) === true) {\n          gameId = data.GameId ? String(data.GameId) : "";\n          if (round == null ? void 0 : round.ended) round = null;\n        }\n      },\n      MsgGameOver: () => {\n        if (round) round.ended = true;\n        previous2 = null;\n      },\n      ClientLeavetableRep: () => {\n        gameId = "";\n        previous2 = battle = null;\n      },\n      ClientLoginRep: reset,\n      CcUserUsingGoodsRep: (packet) => {\n        var _a;\n        const id = Number((_a = (packet == null ? void 0 : packet.Protocol) ?? packet) == null ? void 0 : _a.GoodsBaseID);\n        if (Math.floor(id / 100) === HAND_REFRESH_GOODS_GROUP) pendingMulligan = 0;\n      }\n    };\n    function bind(next) {\n      var _a, _b;\n      if (next === proxy) return;\n      for (const [name, fn] of Object.entries(nativeEvents)) (_a = proxy == null ? void 0 : proxy.off) == null ? void 0 : _a.call(proxy, name, owner, fn);\n      proxy = next;\n      for (const [name, fn] of Object.entries(nativeEvents)) (_b = proxy == null ? void 0 : proxy.on) == null ? void 0 : _b.call(proxy, name, owner, fn);\n      roomModel = findNativeListenerOwner(\n        proxy,\n        ["ClientSitdownRep", "ClientTableinfoRep", "GsCModifyUserseatNtf"],\n        (value) => value && "TableId" in value && "TabbleSeatInfos" in value\n      );\n      goods = null;\n      reset();\n    }\n    function handRefreshCount() {\n      goods ??= findNativeListenerOwner(proxy, GOODS_EVENTS, (value) => typeof (value == null ? void 0 : value.GetGoodsNumByFourID) === "function");\n      return read2(() => goods.GetGoodsNumByFourID(HAND_REFRESH_GOODS_GROUP));\n    }\n    function watchReady(control, scope) {\n      var _a, _b;\n      const button2 = control == null ? void 0 : control.button;\n      if (buttons && buttons.button === button2 && buttons.scope === scope) return;\n      if (buttons) (_b = (_a = buttons.button).off) == null ? void 0 : _b.call(_a, "click", owner, buttons.listener);\n      buttons = null;\n      if (typeof (button2 == null ? void 0 : button2.on) !== "function") return;\n      const listener = () => {\n        if (acting || Date.now() - gestureAt > 260) return;\n        gestureAt = -Infinity;\n        manual = { scope, kind: control.kind, at: Date.now(), serial: 0 };\n      };\n      button2.on("click", owner, listener);\n      buttons = { scope, button: button2, listener };\n    }\n    function confirmManual(control, scope) {\n      if (!manual || manual.scope !== scope || Date.now() - manual.at > 12e3) {\n        manual = null;\n        return 0;\n      }\n      if (!manual.serial && (manual.kind === "match" ? control == null ? void 0 : control.matching : (control == null ? void 0 : control.ready) === true)) manual.serial = ++manualId;\n      return manual.serial;\n    }\n    function scan() {\n      var _a;\n      const game = (_a = win2[CORE]) == null ? void 0 : _a.game;\n      const gc = win2.GameContext ?? read2(() => game.getClass("GameContext"));\n      const run = () => scanScene(game, gc);\n      return typeof (game == null ? void 0 : game.withSceneCycle) === "function" ? game.withSceneCycle(run) : run();\n    }\n    function scanScene(game, gc) {\n      var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n, _o, _p, _q;\n      const nativeViewer = read2(() => gc.IsViewerOrReplay());\n      if (nativeViewer === true || !game && nativeViewer !== false) return null;\n      const contextManager = read2(() => gc.GameManager);\n      const dispatcher = read2(() => win2.GameEventDispatcher.I()) ?? ((_a = game == null ? void 0 : game.getDispatcher) == null ? void 0 : _a.call(game));\n      const nativeBattle = (gc == null ? void 0 : gc.IsInGame) === true ? (_b = contextManager == null ? void 0 : contextManager.GameControler) == null ? void 0 : _b.GameScene : null;\n      const scene = ((_c = game == null ? void 0 : game.getScene) == null ? void 0 : _c.call(game)) ?? nativeBattle ?? ((_d = findNativeListenerOwner(dispatcher, ["SWITCH_SCENE"], (value) => value && "CurrentScene" in value)) == null ? void 0 : _d.CurrentScene);\n      if (!scene || scene.destroyed || scene.IsViewer === true || ((_e = game == null ? void 0 : game.isReplay) == null ? void 0 : _e.call(game, scene))) return null;\n      const manager = scene.Manager ?? contextManager;\n      const battleScene = scene === nativeBattle || ((_f = manager == null ? void 0 : manager.GameControler) == null ? void 0 : _f.GameScene) === scene;\n      const self = battleScene ? scene.SelfSeatUi ?? scene.selfSeatUI : null;\n      const seat = nativeSeat(self);\n      bind((manager == null ? void 0 : manager.proxy) ?? ((_g = game == null ? void 0 : game.getServerProxy) == null ? void 0 : _g.call(game)) ?? scene.proxy ?? read2(() => scene.tmManager.proxy) ?? proxy);\n      if (battleScene && (!seat || seat.IsSelf !== true)) return null;\n      const player = read2(() => gc.CurrentPlayer) ?? ((_h = game == null ? void 0 : game.getSelf) == null ? void 0 : _h.call(game));\n      const account = playerId(player == null ? void 0 : player.ClientId);\n      if (!account || battleScene && playerId(((_i = seat.PlayerInfo) == null ? void 0 : _i.ClientId) ?? ((_j = seat.playerInfo) == null ? void 0 : _j.ClientId)) !== account) return null;\n      const windows = windowManager(dispatcher);\n      const window2 = windows == null ? void 0 : windows.CurrentGameWindow;\n      const popup = visible(window2) && window2.parent ? window2 : null;\n      const waitingRoom = !battleScene && roomControls(scene, windows, roomModel);\n      const model = (waitingRoom == null ? void 0 : waitingRoom.model) || roomModel;\n      let table = Number((model == null ? void 0 : model.TableId) || ((_k = model == null ? void 0 : model.TableSimpleInfo) == null ? void 0 : _k.TableID) || ((_l = model == null ? void 0 : model.TableSimpleInfo) == null ? void 0 : _l.TableId) || ((_m = model == null ? void 0 : model.TableSetting) == null ? void 0 : _m.TableID));\n      const master = table > 0 ? playerId((_n = model == null ? void 0 : model.TableSimpleInfo) == null ? void 0 : _n.MasterUserId) : "";\n      if (!table && battleScene) {\n        const title = /\\[(-?\\d+)\\]$/.exec(read2(() => scene.getTopInfo()) || "");\n        if (title) table = Number(title[1]) + 1e5 * (1e3 * Number((_o = gc == null ? void 0 : gc.GetGroupID) == null ? void 0 : _o.call(gc)) + Number((_p = gc == null ? void 0 : gc.GetModeType) == null ? void 0 : _p.call(gc)));\n        if (!table && (round == null ? void 0 : round.scene) === scene && round.account === account && (round.ended || manager.IsGameOver)) table = Number(round.room);\n      }\n      const rank = rankMode(gc, scene, table);\n      const team = rank ? duoTeam(scene, proxy, account) : null;\n      if (!battleScene && !waitingRoom && !(team == null ? void 0 : team.inLobby)) return null;\n      const teamLobby = !battleScene && !waitingRoom && (team == null ? void 0 : team.inLobby);\n      if (!teamLobby && (!Number.isSafeInteger(table) || table <= 0)) return null;\n      const room = teamLobby ? "team:" + team.id : String(table);\n      const roster = teamLobby ? team.members : waitingRoom ? tableRoster(model) : battleRoster((gc == null ? void 0 : gc.Seats) ?? (manager == null ? void 0 : manager.Seats), (_q = game == null ? void 0 : game.getSeatUIs) == null ? void 0 : _q.call(game));\n      const index = seat ? nativeSeatId(self) : roster.indexOf(account);\n      if (roster[index] !== account) return null;\n      const started = manager == null ? void 0 : manager.GameStartPlay;\n      if ((battle == null ? void 0 : battle.scene) !== scene || battle.seat !== seat || battle.room !== room || battle.account !== account || battle.started !== started || gameId && battle.gameId && battle.gameId !== gameId) {\n        battle = { scene, seat, room, account, gameId, started };\n        epoch++;\n        previous2 = null;\n        lastAction = null;\n      }\n      if (gameId) battle.gameId = gameId;\n      const result = battleScene ? resultControl(windows, popup) : null;\n      const over = !!battleScene && (manager.IsGameOver || !!scene.gameOverMsg || !!result || scene.isNormalOver === true || !!((round == null ? void 0 : round.scene) === scene && round.ended && (!gameId || !round.game || round.game === gameId)));\n      if (battleScene) {\n        if (!round || round.scene !== scene || round.account !== account || round.room !== room || gameId && round.game && round.game !== gameId) {\n          round = { scene, account, room, team: team == null ? void 0 : team.id, serial: ++rounds, ended: false, general: "", game: gameId };\n        }\n        round.ended ||= !!over;\n        if (gameId) round.game = gameId;\n        if (master) round.master = master;\n        if (team && !round.team) round.team = team.id;\n        round.general = generalNames(seat) || round.general;\n      }\n      const sameRound = (round == null ? void 0 : round.account) === account && (round.room === room || teamLobby && round.team === team.id);\n      const phase = battleScene ? over ? "settled" : "battle" : teamLobby ? "team" : "table";\n      const control = teamLobby ? teamReady(team, scene, account, popup) : waitingRoom ? tableReady(waitingRoom, account, popup) : null;\n      const scope = `${room}:${epoch}`;\n      watchReady(control, scope);\n      const canOperate = read2(() => gc.CanOperationInGame()) !== false && scene.IsPause !== true;\n      const operation = phase === "battle" && canOperate && !seat.IsDead && !seat.IsAiControl;\n      const choiceWindow = phase === "battle" ? read2(() => windows.GetInstanceWindow("MultipleChoiceWindow")) : null;\n      const cardWindow = phase === "battle" ? read2(() => windows.GetInstanceWindow("SelectCardWindow")) : null;\n      const inspecting = !!popup && READ_ONLY_WINDOWS.some((name) => read2(() => windows.GetInstanceWindow(name)) === popup);\n      const displayOnly = inspecting || popup && (popup === choiceWindow && (choiceWindow.isClosing || choiceWindow.closeing || choiceWindow.seat && choiceWindow.seat !== seat) || popup === cardWindow && (cardWindow.isClosing || cardWindow.closeing) || PINDIAN_DISPLAY_WINDOWS.some((name) => read2(() => windows.GetInstanceWindow(name)) === popup));\n      const choice = operation && (!popup || popup === choiceWindow) && multiChoicePrompt(choiceWindow, seat);\n      const controls = operation && readPrompt(scene, self, seat, displayOnly ? null : popup, inspecting);\n      const windowChoice = operation && (controls == null ? void 0 : controls.kind) !== "wuxie" && (!displayOnly && popup !== choiceWindow && timedWindowPrompt(popup, seat, popup !== cardWindow) || (!popup || popup === cardWindow) && cardChoicePrompt(cardWindow));\n      const prompt = operation ? choice || windowChoice || controls : null;\n      if (prompt && (!previous2 || previous2.kind !== prompt.kind || previous2.refs.length !== prompt.refs.length || previous2.refs.some((ref, i) => ref !== prompt.refs[i]))) serial++;\n      previous2 = prompt;\n      const busy = !canOperate || !!popup && !displayOnly;\n      return {\n        self,\n        room,\n        epoch,\n        seat: index,\n        roster,\n        nickname: player.Nickname ?? player.NickName,\n        game: battleScene ? battle.gameId : "",\n        busy,\n        prompt,\n        phase,\n        general: sameRound ? round.general : "",\n        playedRoom: sameRound ? round.room : "",\n        playedGame: sameRound ? round.game : "",\n        round: sameRound ? round.serial : 0,\n        ended: sameRound && round.ended,\n        master: !teamLobby && (master || (battleScene && sameRound ? round.master : "")),\n        rank,\n        team: team == null ? void 0 : team.id,\n        teamMembers: team == null ? void 0 : team.members,\n        leader: team == null ? void 0 : team.leader,\n        ready: (control == null ? void 0 : control.ready) === true,\n        canReady: !!(control == null ? void 0 : control.button) && control.kind === "ready" && autoReadyEpoch !== epoch,\n        manualReady: confirmManual(control, scope),\n        nextResult: result && settledWindows.get(result.node) !== result.node.gameResult ? result.name : "",\n        control,\n        result,\n        operation,\n        windows,\n        popup\n      };\n    }\n    function current() {\n      const value = read2(scan);\n      if (!value) {\n        previous2 = battle = null;\n        watchReady(null, "");\n      }\n      return value;\n    }\n    function snapshot() {\n      const live2 = current();\n      if (!live2) return null;\n      const { self, prompt, control, result, operation, windows, popup, ...state } = live2;\n      const actionable = prompt && (prompt.isChoice || prompt.isWindowChoice || prompt.isBar || prompt.isPindian || prompt.covered);\n      return { ...state, prompt: actionable ? {\n        id: serial,\n        kind: prompt.kind,\n        skill: prompt.skill,\n        pass: prompt.pass,\n        coordinated: prompt.kind === "play" && !!(prompt.isChoice || prompt.isPindian),\n        cards: prompt.cards.map((card) => card.info)\n      } : null };\n    }\n    function action(request) {\n      var _a, _b, _c;\n      const live2 = current();\n      if ((request == null ? void 0 : request.type) === "mulligan") {\n        if ((live2 == null ? void 0 : live2.phase) !== "battle" || live2.room !== request.room || live2.round !== request.round || !live2.round) return null;\n        if (mulliganRound === live2.round && pendingMulligan > Date.now()) return null;\n        const button2 = mulliganButton(live2.windows, live2.popup, nativeSeat(live2.self), handRefreshCount);\n        const Event = (_a = win2.Laya) == null ? void 0 : _a.Event;\n        if (!button2 || typeof Event !== "function") return null;\n        const click = new Event().setTo(Event.CLICK, button2, button2);\n        mulliganRound = live2.round;\n        pendingMulligan = Date.now() + 2400;\n        if (button2.event(Event.CLICK, click) === false) {\n          pendingMulligan = 0;\n          return null;\n        }\n        return "acted";\n      }\n      if ((request == null ? void 0 : request.type) === "ready" || (request == null ? void 0 : request.type) === "settle") {\n        if (!live2 || live2.room !== request.room || live2.epoch !== request.epoch || live2.round !== request.round) return null;\n        if (request.type === "settle") {\n          if (!live2.ended || !live2.nextResult || live2.nextResult !== request.result) return null;\n          const { node, method } = live2.result;\n          settledWindows.set(node, node.gameResult);\n          node[method]();\n          return "acted";\n        }\n        if (!live2.canReady || live2.phase === "team" && !live2.ended) return null;\n        autoReadyEpoch = live2.epoch;\n        acting = true;\n        try {\n          return live2.control.press() ? "acted" : null;\n        } finally {\n          acting = false;\n        }\n      }\n      const prompt = live2 == null ? void 0 : live2.prompt;\n      if (!prompt || prompt.kind !== "wuxie" || live2.room !== (request == null ? void 0 : request.room) || request.key !== `${live2.epoch}:${serial}` || lastAction === request.key || prompt.popup) return null;\n      if (request.type === "pass" && prompt.pass) {\n        lastAction = request.key;\n        if (prompt.selectorCancel) prompt.selector.btnClick(prompt.selectorCancel);\n        else prompt.bar.Button_Click(prompt.cancel);\n        return "acted";\n      }\n      if (request.type !== "use" || prompt.isChoice) return null;\n      const card = prompt.cards.find((item) => item.info.id === request.id);\n      if (!card || prompt.hand.some((ui) => ui !== card.ui && (ui.Selected ?? ui.selected))) return null;\n      lastAction = request.key;\n      if (!(card.ui.Selected ?? card.ui.selected)) card.ui.setSelected(true);\n      if (visible(prompt.selector) && list(prompt.selector.btnList).some(enabled)) return "choice";\n      const hand = live2.self.CardContainer ?? live2.self.cardContainer;\n      const context = (hand == null ? void 0 : hand.SelectContext) ?? (hand == null ? void 0 : hand.selectCardContext);\n      if (context === prompt.context && visible(prompt.bar) && enabled(prompt.ok) && (card.ui.Selected ?? card.ui.selected)) {\n        prompt.bar.Button_Click(prompt.ok);\n      } else if ((card.ui.Selected ?? card.ui.selected) && ((_c = (_b = current()) == null ? void 0 : _b.prompt) == null ? void 0 : _c.kind) === "wuxie") {\n        return "choice";\n      }\n      return "acted";\n    }\n    return {\n      snapshot,\n      action,\n      markGesture: () => {\n        gestureAt = Date.now();\n      },\n      self: () => {\n        var _a, _b;\n        return ((_a = battle == null ? void 0 : battle.scene) == null ? void 0 : _a.SelfSeatUi) ?? ((_b = battle == null ? void 0 : battle.scene) == null ? void 0 : _b.selfSeatUI);\n      },\n      dispose: () => {\n        watchReady(null, "");\n        bind(null);\n      }\n    };\n  }\n\n  // microclient/room-play-frames.js\n  var stalledFrameGap = 1e3 / 30;\n  var fallbackFrameGap = 1e3 / 60 - 1;\n  function createBackgroundFrames(win2) {\n    let stage, loop, descriptor, timer2;\n    function stop() {\n      if (!stage) return;\n      win2.clearInterval(timer2);\n      if (stage._loop === loop) {\n        if (descriptor) Object.defineProperty(stage, "_loop", descriptor);\n        else delete stage._loop;\n      }\n      stage = loop = descriptor = null;\n    }\n    function update(enabled2) {\n      var _a;\n      const next = enabled2 ? (_a = win2.Laya) == null ? void 0 : _a.stage : null;\n      if (next === stage && (stage == null ? void 0 : stage._loop) === loop) return;\n      stop();\n      if (typeof (next == null ? void 0 : next._loop) !== "function") return;\n      const own = Object.getOwnPropertyDescriptor(next, "_loop");\n      if (own ? !own.writable : !Object.isExtensible(next)) return;\n      let lastNative = win2.performance.now(), lastFrame = lastNative;\n      let recovering = false;\n      const current = next._loop;\n      const mayRender = () => win2.document.visibilityState === "visible" && next.renderingEnabled !== false && next.frameRate !== "sleep";\n      const wrapped = function(...args) {\n        const now = win2.performance.now();\n        const recoveringBeforeFrame = recovering && mayRender();\n        if (!recoveringBeforeFrame || now - lastNative < stalledFrameGap) recovering = false;\n        lastNative = now;\n        if (recoveringBeforeFrame && now - lastFrame < fallbackFrameGap) return;\n        lastFrame = now;\n        return current.apply(this, args);\n      };\n      try {\n        next._loop = wrapped;\n      } catch (_) {\n        return;\n      }\n      if (next._loop !== wrapped) return;\n      stage = next;\n      loop = wrapped;\n      descriptor = own;\n      timer2 = win2.setInterval(() => {\n        if (next._loop !== wrapped || !mayRender()) return;\n        const now = win2.performance.now();\n        if (now - lastNative >= stalledFrameGap) recovering = true;\n        if (!recovering || now - lastFrame < fallbackFrameGap) return;\n        lastFrame = now;\n        current.call(next);\n      }, 8);\n    }\n    return { update, stop };\n  }\n\n  // microclient/room-play-renderer.js\n  var import_room_play_ipc = __toESM(require_room_play_ipc(), 1);\n  var SUITS = { 1: "\\u2665", 2: "\\u2666", 3: "\\u2663", 4: "\\u2660" };\n  var SUIT_NAMES = { 1: "\\u7EA2\\u6843", 2: "\\u65B9\\u7247", 3: "\\u6885\\u82B1", 4: "\\u9ED1\\u6843" };\n  var ranks = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];\n  var EDITOR = \'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]\';\n  var STYLE = `\n  :host { position:fixed; z-index:2147482899; width:max-content; max-width:min(430px, calc(100vw - 16px)); font:12px/1.35 "Microsoft YaHei",sans-serif }\n  :host([hidden]) { display:none }\n  section { box-sizing:border-box; min-width:126px; max-height:min(240px,48vh); overflow:auto; padding:5px 7px;\n    background:#201b17f5; color:#f3e6cb; border:1px solid #7f6742; border-radius:8px; box-shadow:0 4px 16px #0008 }\n  section::-webkit-scrollbar { width:6px }\n  section::-webkit-scrollbar-thumb { background:#8c7047; border-radius:4px }\n  .account { display:flex; gap:6px; align-items:center; padding:3px 0; min-width:0 }\n  .account + .account { border-top:1px solid #a9885142 }\n  button { box-sizing:border-box; font:inherit; cursor:pointer; border-radius:4px; color:inherit }\n  button:focus-visible { outline:2px solid #ffe0a1; outline-offset:1px }\n  .name { flex:0 1 8em; min-width:3em; border:0; padding:3px 4px; text-align:left;\n    overflow:hidden; text-overflow:ellipsis; white-space:nowrap; background:transparent; color:#ecd09b }\n  .name:hover { background:#57452b; color:#fff1d5 }\n  .cards { display:flex; align-items:center; flex:1 1 auto; flex-wrap:wrap; gap:4px; min-width:0 }\n  .card { display:flex; align-items:center; gap:4px; padding:2px 5px; min-height:25px;\n    background:#f2e3c8; border:1px solid #d8b878; color:#211915; white-space:nowrap }\n  .card:hover { background:#fff3d8; border-color:#fae2a9 }\n  .card b { font-weight:700; font-variant-numeric:tabular-nums }\n  .red { color:#962e2a }\n  .number { color:#5c482c; border-inline-start:1px solid #b8a27f; padding-inline-start:4px; font-size:11px }\n  .hint { color:#cfbea2; white-space:nowrap }\n`;\n  var win = window;\n  var doc = win.document;\n  var native = createNativeRoomPlay(win);\n  var frames = createBackgroundFrames(win);\n  var send = (type, data) => win.postMessage({ type, data }, win.location.origin);\n  var editor = (element) => {\n    var _a;\n    return (_a = element == null ? void 0 : element.matches) == null ? void 0 : _a.call(element, EDITOR);\n  };\n  var view;\n  var host;\n  var section;\n  var live;\n  var previous;\n  var publishedAt = 0;\n  var holdingW = false;\n  var digits = "";\n  var digitTimer;\n  var keepMedia = false;\n  var background = false;\n  var soundManager;\n  var restoreAutoStop = false;\n  function restoreSound() {\n    var _a;\n    if (soundManager && restoreAutoStop) {\n      soundManager.autoStopMusic = true;\n      if (!doc.hasFocus() && soundManager._isActive === true) (_a = soundManager._stageOnBlur) == null ? void 0 : _a.call(soundManager);\n    }\n    soundManager = null;\n    restoreAutoStop = false;\n  }\n  function updateLiveSound() {\n    var _a, _b;\n    const sound = keepMedia ? (_a = win.Laya) == null ? void 0 : _a.SoundManager : null;\n    if (sound !== soundManager) restoreSound();\n    if (!sound) return;\n    soundManager = sound;\n    if (sound.autoStopMusic === true) {\n      sound.autoStopMusic = false;\n      restoreAutoStop = true;\n    }\n    if (sound._isActive === false) (_b = sound._stageOnFocus) == null ? void 0 : _b.call(sound);\n  }\n  function activeView() {\n    return live && (view == null ? void 0 : view.epoch) === live.epoch && view.room === live.room ? view : null;\n  }\n  function command(type, fields = {}) {\n    const current = activeView();\n    if (!current || !doc.hasFocus()) return;\n    send(import_room_play_ipc.default.command, { type, revision: current.revision, room: current.room, epoch: current.epoch, ...fields });\n  }\n  function button(text, title, className, use) {\n    const node = doc.createElement("button");\n    node.type = "button";\n    node.className = className;\n    node.textContent = text;\n    node.title = title;\n    node.setAttribute("aria-label", title);\n    node.addEventListener("click", (event) => {\n      if (event.isTrusted) use();\n    });\n    return node;\n  }\n  function span(text, name) {\n    const node = doc.createElement("span");\n    node.className = name;\n    node.textContent = text;\n    return node;\n  }\n  function mount() {\n    if (host || !doc.body) return;\n    host = doc.createElement("div");\n    host.id = "sgs-room-wuxie";\n    host.hidden = true;\n    const root = host.attachShadow({ mode: "open" });\n    const style = doc.createElement("style");\n    style.textContent = STYLE;\n    section = doc.createElement("section");\n    section.setAttribute("aria-label", "\\u540C\\u623F\\u95F4\\u8D26\\u53F7\\u7684\\u65E0\\u61C8\\u53EF\\u51FB");\n    root.append(style, section);\n    doc.body.append(host);\n  }\n  function render() {\n    const current = activeView();\n    if (!(current == null ? void 0 : current.groups.length)) {\n      if (host) host.hidden = true;\n      return;\n    }\n    mount();\n    if (!section) return;\n    const widestRow = Math.max(0, ...current.groups.map((group) => group.cards.length * 46 + (group.skill ? 84 : 0)));\n    host.style.width = Math.max(236, Math.min(430, 110 + widestRow)) + "px";\n    const rows = current.groups.map((group) => {\n      const row = doc.createElement("div");\n      row.className = "account";\n      const holder = group.general || group.nickname;\n      const label = button(holder, `\\u5207\\u6362\\u5230 ${holder}${group.general ? `\\uFF08${group.nickname}\\uFF09` : ""}`, "name", () => command("account", { tab: group.tab }));\n      const cards = doc.createElement("div");\n      cards.className = "cards";\n      for (const card of group.cards) {\n        const rank = ranks[card.rank];\n        const node = button(\n          "",\n          `${holder} \\xB7 ${SUIT_NAMES[card.suit]}${rank} \\u65E0\\u61C8\\u53EF\\u51FB \\xB7 W + ${card.number}`,\n          "card",\n          () => command("use", { number: card.number })\n        );\n        const face = doc.createElement("b");\n        face.textContent = SUITS[card.suit] + rank;\n        if ([1, 2].includes(card.suit)) face.className = "red";\n        node.append(face, span(card.number, "number"));\n        cards.append(node);\n      }\n      if (group.skill) cards.append(span("\\u6280\\u80FD\\u624B\\u52A8\\u5904\\u7406", "hint"));\n      else if (!group.cards.length) cards.append(span("\\u7B49\\u5F85\\u54CD\\u5E94", "hint"));\n      row.append(label, cards);\n      return row;\n    });\n    section.textContent = "";\n    section.append(...rows);\n    place();\n  }\n  function place() {\n    var _a, _b;\n    if (!host || !((_a = activeView()) == null ? void 0 : _a.groups.length)) return;\n    const self = native.self();\n    const tactics = ((self == null ? void 0 : self.zhanFaItems) ?? []).find((item) => (item == null ? void 0 : item.visible) && !item.destroyed);\n    const slot = [self == null ? void 0 : self.pveZhanfaPanel, self == null ? void 0 : self.zhanfaPanel, tactics, self == null ? void 0 : self.seatAvatar, self == null ? void 0 : self.seatBaseSprite, self].map((node) => nativeBox(win, node)).find(Boolean);\n    host.hidden = false;\n    const { width, height } = host.getBoundingClientRect();\n    const left = slot ? slot.left - (tactics ? 0 : width + 8) : Math.max(8, win.innerWidth - width - 204);\n    const top = slot ? slot.top - (tactics ? height + 5 : 0) : win.innerHeight - height - 145;\n    const clamp = (value, limit) => Math.max(8, Math.min(limit - 8, value));\n    const preferred = [clamp(left, win.innerWidth - width), clamp(top, win.innerHeight - height)];\n    const core = (_b = doc.querySelector(\'[data-sgs-toolbox="core"]\')) == null ? void 0 : _b.getBoundingClientRect();\n    let position = preferred;\n    let coversCore = false;\n    if ((core == null ? void 0 : core.width) && core.height) {\n      const overlaps = ([x2, y2]) => x2 < core.right && x2 + width > core.left && y2 < core.bottom && y2 + height > core.top;\n      const [x, y] = preferred;\n      if (overlaps(preferred)) {\n        const candidates = [[core.left - width - 6, y], [core.right + 6, y], [x, core.top - height - 6], [x, core.bottom + 6]].map(([x2, y2]) => [clamp(x2, win.innerWidth - width), clamp(y2, win.innerHeight - height)]).filter((point) => !overlaps(point)).sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y));\n        position = candidates[0] ?? preferred;\n        coversCore = !candidates.length;\n      }\n    }\n    host.style.zIndex = coversCore ? "2147483646" : "";\n    host.style.left = position[0] + "px";\n    host.style.top = position[1] + "px";\n  }\n  function tick(force = false) {\n    if (keepMedia) {\n      updateLiveSound();\n      frames.update(background);\n    }\n    const before = activeView();\n    live = native.snapshot();\n    if (live && editor(doc.activeElement)) live.busy = true;\n    const data = JSON.stringify(live);\n    const now = Date.now();\n    if (force || previous !== data || live && now - publishedAt >= 800) {\n      previous = data;\n      publishedAt = now;\n      send(import_room_play_ipc.default.state, live);\n    }\n    if (before !== activeView()) render();\n    else if (live && host && !host.hidden) place();\n  }\n  function finishDigits(use) {\n    var _a;\n    clearTimeout(digitTimer);\n    const number = Number(digits);\n    digits = "";\n    if (use && ((_a = activeView()) == null ? void 0 : _a.groups.some((group) => group.cards.some((card) => card.number === number)))) command("use", { number });\n  }\n  function resetKeys() {\n    holdingW = false;\n    finishDigits(false);\n  }\n  win.addEventListener("keydown", (event) => {\n    var _a;\n    if (!event.isTrusted || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.composedPath().some(editor)) return;\n    if (event.code === "KeyC" || event.code === "KeyK") {\n      if (event.shiftKey) return;\n      if (!event.repeat) send(import_room_play_ipc.default.command, { type: event.code === "KeyC" ? "switch" : "mulligan" });\n      if (view == null ? void 0 : view.canSwitch) {\n        event.preventDefault();\n        event.stopImmediatePropagation();\n      }\n      return;\n    }\n    const current = activeView();\n    if (!current || !doc.hasFocus()) return;\n    const { code } = event;\n    const digit = (_a = /^(?:Digit|Numpad)([0-9])$/.exec(code)) == null ? void 0 : _a[1];\n    const hasCards = current.groups.some((group) => group.cards.length);\n    if (code === "KeyW" && hasCards) {\n      if (!event.repeat) holdingW = true;\n    } else if (code === "KeyQ" && current.canPass) {\n      if (!event.repeat) {\n        tick();\n        command("pass");\n      }\n    } else if (holdingW && digit !== void 0) {\n      if (!event.repeat) {\n        const labels = current.groups.flatMap((group) => group.cards.map((card) => String(card.number)));\n        digits += digit;\n        clearTimeout(digitTimer);\n        const matches = labels.filter((label) => label.startsWith(digits));\n        if (matches.length === 0) finishDigits(false);\n        else if (matches.length === 1 && matches[0] === digits) finishDigits(true);\n        else digitTimer = setTimeout(() => finishDigits(true), 420);\n      }\n    } else return;\n    event.preventDefault();\n    event.stopImmediatePropagation();\n  }, true);\n  win.addEventListener("keyup", (event) => {\n    if (!event.isTrusted || event.code !== "KeyW") return;\n    if (holdingW) finishDigits(true);\n    holdingW = false;\n  }, true);\n  win.addEventListener("blur", resetKeys);\n  for (const type of ["mouseup", "pointerup", "touchend"]) win.addEventListener(type, (event) => {\n    var _a;\n    if (event.isTrusted && ((_a = event.target) == null ? void 0 : _a.tagName) === "CANVAS") native.markGesture();\n  }, true);\n  win.addEventListener("resize", place);\n  win.addEventListener("message", (event) => {\n    if (event.source !== win || event.origin !== win.location.origin) return;\n    const { type, data } = event.data ?? {};\n    if (type === import_room_play_ipc.default.view) {\n      finishDigits(false);\n      view = data;\n      render();\n    }\n    if (type === import_room_play_ipc.default.action) {\n      if ((data == null ? void 0 : data.type) === "rescan") {\n        tick(true);\n        return;\n      }\n      if ((data == null ? void 0 : data.type) === "live-media") {\n        keepMedia = data.enabled === true;\n        background = keepMedia && data.background === true;\n        updateLiveSound();\n        frames.update(background);\n        return;\n      }\n      let result;\n      try {\n        result = native.action(data);\n      } catch (_) {\n      }\n      tick();\n      if (result === "choice") send(import_room_play_ipc.default.result, data.revision);\n    }\n  });\n  var timer = win.setInterval(tick, 100);\n  win.addEventListener("pagehide", () => {\n    win.clearInterval(timer);\n    native.dispose();\n    keepMedia = false;\n    frames.stop();\n    restoreSound();\n    resetKeys();\n    view = live = null;\n    render();\n    send(import_room_play_ipc.default.state, null);\n  });\n  win.addEventListener("pageshow", (event) => {\n    if (!event.persisted) return;\n    previous = void 0;\n    timer = win.setInterval(tick, 100);\n    tick();\n  });\n  tick();\n})();\n').catch(() => {
        });
      }
      module.exports = { connect };
    }
  });
  return require_room_play_preload();
})();

(() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __esm = (fn, res) => function __init() {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  };
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/shared/access-failure.js
  var ACCESS_FAILURE;
  var init_access_failure = __esm({
    "src/shared/access-failure.js"() {
      ACCESS_FAILURE = {
        storage: "\u65E0\u6CD5\u8BFB\u53D6\u672C\u673A\u6807\u8BC6\uFF0C\u8BF7\u68C0\u67E5\u5B58\u50A8\u6743\u9650",
        network: "\u672A\u80FD\u8FDE\u63A5\u6838\u9A8C\u670D\u52A1",
        busy: "\u6838\u9A8C\u8BF7\u6C42\u8FC7\u591A\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5",
        service: "\u6838\u9A8C\u670D\u52A1\u6682\u4E0D\u53EF\u7528",
        receipt: "\u6838\u9A8C\u56DE\u6267\u65E0\u6548",
        bridge: "\u811A\u672C\u6838\u9A8C\u901A\u9053\u5F02\u5E38",
        desktop: "\u5FAE\u7AEF\u6838\u9A8C\u901A\u9053\u5F02\u5E38\uFF0C\u8BF7\u68C0\u67E5\u5E95\u5C42\u66F4\u65B0",
        timeout: "\u6838\u9A8C\u54CD\u5E94\u8D85\u65F6"
      };
    }
  });

  // src/shared/access-timeout.js
  var access_timeout_exports = {};
  __export(access_timeout_exports, {
    ACCESS_RECHECK_MS: () => ACCESS_RECHECK_MS,
    ACCESS_TIMEOUT_MS: () => ACCESS_TIMEOUT_MS,
    accessRetryMs: () => accessRetryMs
  });
  function accessRetryMs(attempt, failure) {
    const delay = retryMs[Math.min(attempt, retryMs.length - 1)];
    return failure === ACCESS_FAILURE.busy ? Math.max(12e4, delay) : delay;
  }
  var ACCESS_TIMEOUT_MS, ACCESS_RECHECK_MS, retryMs;
  var init_access_timeout = __esm({
    "src/shared/access-timeout.js"() {
      init_access_failure();
      ACCESS_TIMEOUT_MS = 12e3;
      ACCESS_RECHECK_MS = 30 * 6e4;
      retryMs = [3e4, 12e4, 3e5, 9e5];
    }
  });

  // microclient/preload.cjs
  var require_preload = __commonJS({
    "microclient/preload.cjs"() {
      (async function() {
        var _a, _b, _c, _d, _e, _f, _g;
        try {
          if (window.top !== window.self || window.__SGS_TOOLBOX_MICRO_PRELOAD__) return;
          if (!/^https?:\/\/web\.sanguosha\.com\/220\/h5_2\/index(?:_\d+)?\.php(?:[?#]|$)/.test(window.location.href)) return;
          window.__SGS_TOOLBOX_MICRO_PRELOAD__ = true;
          const electron = __require("electron");
          const reservation = electron.ipcRenderer.sendSync("sgs-toolbox:seckill-reservation:v1");
          if (reservation == null ? void 0 : reservation.assignment) {
            window.addEventListener("message", (event) => {
              var _a2, _b2;
              if (event.source === window && event.origin === location.origin && ((_a2 = event.data) == null ? void 0 : _a2.type) === "sgs-toolbox-seckill-reservation-result" && ((_b2 = event.data.report) == null ? void 0 : _b2.id) === reservation.assignment.id) {
                electron.ipcRenderer.send("sgs-toolbox:seckill-reservation-result:v1", event.data.report);
              }
            });
          }
          try {
            if (typeof MicroclientRoomPlayPreload !== "undefined") MicroclientRoomPlayPreload.connect(window, electron);
          } catch (error) {
            console.warn("[\u5DE5\u5177\u7BB1\u5FAE\u7AEF] \u540C\u623F\u95F4\u534F\u4F5C\u521D\u59CB\u5316\u5931\u8D25", error);
          }
          if (window.addEventListener) window.addEventListener("message", async (event) => {
            const message = event.data;
            if (event.source !== window || !message || message.type !== "sgs-toolbox-update-request" || typeof message.id !== "string" || message.id.length > 100 || !["check", "install", "rollback"].includes(message.action)) return;
            try {
              window.postMessage({ type: "sgs-toolbox-update-result", id: message.id, result: await electron.ipcRenderer.invoke("sgs-toolbox:update:v1", message.action) }, window.location.origin);
            } catch (error) {
              const detail = error.message.replace(/^Error invoking remote method 'sgs-toolbox:update:v1': (?:Error: )?/, "");
              window.postMessage({ type: "sgs-toolbox-update-result", id: message.id, error: detail }, window.location.origin);
            }
          });
          if (window.addEventListener) window.addEventListener("message", async (event) => {
            const m = event.data;
            if (event.source !== window || event.origin !== window.location.origin || (m == null ? void 0 : m.type) !== "sgs-toolbox-alipay-request" || typeof m.id !== "string" || m.id.length > 100 || typeof m.url !== "string" || m.url.length > 65536) return;
            try {
              window.postMessage({ type: "sgs-toolbox-alipay-result", id: m.id, result: await electron.ipcRenderer.invoke("sgs-toolbox:alipay:v1", m.url) }, window.location.origin);
            } catch (e) {
              window.postMessage({ type: "sgs-toolbox-alipay-result", id: m.id, error: e.message }, window.location.origin);
            }
          });
          if (window.addEventListener) window.addEventListener("message", async (event) => {
            const message = event.data;
            if (event.source !== window || event.origin !== window.location.origin || (message == null ? void 0 : message.type) !== "sgs-toolbox-mobile-skin-request" || typeof message.id !== "string" || !/^[a-f0-9]{32}$/.test(message.id)) return;
            if (message.cancel === true) {
              electron.ipcRenderer.send("sgs-toolbox:mobile-skin-cancel:v1", message.id);
              return;
            }
            if (typeof message.url !== "string" || message.url.length > 512 || !Number.isSafeInteger(message.limit)) return;
            const range = message.range;
            if (range !== void 0 && (!range || typeof range !== "object" || Object.keys(range).length > 2 || Object.values(range).some((value) => !Number.isSafeInteger(value)))) return;
            try {
              const bytes = await electron.ipcRenderer.invoke("sgs-toolbox:mobile-skin:v1", { id: message.id, url: message.url, limit: message.limit, range, sha256: message.sha256 });
              window.postMessage({ type: "sgs-toolbox-mobile-skin-result", id: message.id, bytes }, window.location.origin, [bytes]);
            } catch (error) {
              const detail = error.message.replace(/^Error invoking remote method 'sgs-toolbox:mobile-skin:v1': (?:Error: )?/, "");
              window.postMessage({ type: "sgs-toolbox-mobile-skin-result", id: message.id, error: detail }, window.location.origin);
            }
          });
          if (window.addEventListener) window.addEventListener("message", async (event) => {
            const message = event.data;
            if (event.source !== window || event.origin !== window.location.origin || !["sgs-toolbox-local-sync-enroll", "sgs-toolbox-local-sync-cache"].includes(message == null ? void 0 : message.type) || !/^[a-f0-9]{32}$/.test(message.id ?? "")) return;
            const operation = message.type.endsWith("-enroll") ? "enroll" : "cache";
            const reply = { type: message.type + "-result", id: message.id };
            try {
              reply.result = await electron.ipcRenderer.invoke("sgs-toolbox:local-sync-" + operation + ":v1", message.payload);
            } catch (_) {
            }
            window.postMessage(reply, window.location.origin);
          });
          if (window.addEventListener) window.addEventListener("message", async (event) => {
            const message = event.data;
            if (event.source !== window || event.origin !== window.location.origin || (message == null ? void 0 : message.type) !== "sgs-toolbox-private-sync-http" || typeof message.id !== "string" || !/^[a-f0-9]{32}$/.test(message.id)) return;
            const { id, url, body, device } = message;
            if (message.cancel === true) {
              electron.ipcRenderer.send("sgs-toolbox:private-sync-http-cancel:v1", id);
              return;
            }
            if (typeof url !== "string" || url.length > 512 || typeof body !== "string" || body.length > 24 * 1024 * 1024) return;
            const send = (data) => window.postMessage({ type: "sgs-toolbox-private-sync-http-result", id, ...data }, window.location.origin);
            try {
              send({ reply: await electron.ipcRenderer.invoke("sgs-toolbox:private-sync-http:v1", { id, url, body, device }) });
            } catch (error) {
              send({ error: error.message });
            }
          });
          (_a = window.addEventListener) == null ? void 0 : _a.call(window, "message", async (event) => {
            const message = event.data;
            const profile = (message == null ? void 0 : message.type) === "sgs-toolbox-user-settings-request";
            if (event.source !== window || event.origin !== window.location.origin || !profile && (message == null ? void 0 : message.type) !== "sgs-toolbox-shared-plugins-request" || typeof message.id !== "string" || !/^[a-f0-9]{32}$/.test(message.id)) return;
            const reply = { type: profile ? "sgs-toolbox-user-settings-result" : "sgs-toolbox-shared-plugins-result", id: message.id };
            try {
              reply.result = await electron.ipcRenderer.invoke(profile ? "sgs-toolbox:user-settings:v1" : "sgs-toolbox:shared-plugins:v1", message.request);
            } catch (error) {
              reply.error = error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
            }
            window.postMessage(reply, window.location.origin);
          });
          (_c = (_b = electron.ipcRenderer).on) == null ? void 0 : _c.call(_b, "sgs-toolbox:user-settings-changed:v1", (_, change) => {
            window.postMessage({ type: "sgs-toolbox-user-settings-changed", change }, window.location.origin);
          });
          (_e = (_d = electron.ipcRenderer).on) == null ? void 0 : _e.call(_d, "sgs-toolbox:shared-plugins-changed:v1", (_, reloadId) => {
            window.postMessage({ type: "sgs-toolbox-shared-plugins-changed", reloadId }, window.location.origin);
          });
          let source = electron.ipcRenderer.sendSync("sgs-toolbox:source:v1");
          if (source === false) {
            source = await electron.ipcRenderer.invoke("sgs-toolbox:source-after-account:v1");
            if (!source) return;
          }
          if (!source) throw new Error("\u5DE5\u5177\u7BB1\u5FAE\u7AEF\u811A\u672C\u4E0D\u53EF\u7528\uFF0C\u8BF7\u91CD\u65B0\u8FD0\u884C\u5B89\u88C5\u5305");
          (_f = window.addEventListener) == null ? void 0 : _f.call(window, "message", async (event) => {
            const message = event.data;
            if (event.source !== window || event.origin !== window.location.origin || (message == null ? void 0 : message.type) !== "sgs-toolbox-watermark-status" || !/^[a-f0-9]{32}$/.test(message.id ?? "")) return;
            let result;
            try {
              result = await electron.ipcRenderer.invoke("sgs-toolbox:watermark-status:v1");
            } catch (_) {
            }
            window.postMessage({ type: "sgs-toolbox-watermark-status-result", id: message.id, result }, window.location.origin);
          });
          (_g = window.addEventListener) == null ? void 0 : _g.call(window, "message", async (event) => {
            const message = event.data;
            if (event.source !== window || event.origin !== window.location.origin || (message == null ? void 0 : message.type) !== "sgs-toolbox-content-cache" || typeof message.id !== "string" || !/^[a-f0-9]{32}$/.test(message.id) || typeof message.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(message.sha256) || !Number.isSafeInteger(message.limit)) return;
            const { id, sha256, limit } = message;
            let bytes;
            try {
              bytes = await electron.ipcRenderer.invoke("sgs-toolbox:content-cache:v1", { sha256, limit });
            } catch (_) {
            }
            window.postMessage({ type: message.type + "-result", id, bytes }, window.location.origin, bytes ? [bytes] : []);
          });
          const { ACCESS_TIMEOUT_MS: ACCESS_TIMEOUT_MS2 } = (init_access_timeout(), __toCommonJS(access_timeout_exports));
          const bridge = "(" + function(accessTimeout) {
            window.__SGS_TOOLBOX_CONTENT_CACHE__ = (sha256, limit, signal) => new Promise((resolve) => {
              if (signal.aborted) {
                resolve(null);
                return;
              }
              const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
              const finish = (bytes) => {
                clearTimeout(timer);
                window.removeEventListener("message", receive);
                signal.removeEventListener("abort", cancel);
                resolve(bytes ?? null);
              };
              const cancel = () => finish(null);
              const receive = (event) => {
                var _a2;
                if (event.source === window && event.origin === location.origin && ((_a2 = event.data) == null ? void 0 : _a2.type) === "sgs-toolbox-content-cache-result" && event.data.id === id) finish(event.data.bytes);
              };
              const timer = setTimeout(cancel, 1500);
              window.addEventListener("message", receive);
              signal.addEventListener("abort", cancel, { once: true });
              window.postMessage({ type: "sgs-toolbox-content-cache", id, sha256, limit }, location.origin);
            });
            const localRequest = (type, timeout, error) => (request) => new Promise((resolve, reject) => {
              const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
              const finish = () => {
                clearTimeout(timer);
                window.removeEventListener("message", receive);
              };
              const receive = (event) => {
                var _a2;
                if (event.source !== window || event.origin !== location.origin || ((_a2 = event.data) == null ? void 0 : _a2.type) !== type + "-result" || event.data.id !== id) return;
                finish();
                if (event.data.error) reject(new Error(event.data.error));
                else resolve(event.data.result);
              };
              const timer = setTimeout(
                () => {
                  finish();
                  reject(new Error(error));
                },
                type === "sgs-toolbox-shared-plugins" && (request == null ? void 0 : request.action) === "permission-request" ? 125e3 : timeout
              );
              window.addEventListener("message", receive);
              window.postMessage({ type: type + "-request", id, request }, location.origin);
            });
            window.__SGS_TOOLBOX_SHARED_PLUGINS__ = localRequest("sgs-toolbox-shared-plugins", 3e4, "\u5171\u4EAB\u63D2\u4EF6\u5E93\u54CD\u5E94\u8D85\u65F6");
            const settings = localRequest("sgs-toolbox-user-settings", 5e3, "\u8D26\u53F7\u8BBE\u7F6E\u54CD\u5E94\u8D85\u65F6");
            const verify = localRequest("sgs-toolbox-user-settings", accessTimeout, "\u5FAE\u7AEF\u6838\u9A8C\u54CD\u5E94\u8D85\u65F6");
            window.__SGS_TOOLBOX_USER_SETTINGS__ = (request) => (request == null ? void 0 : request.action) === "verify-access" ? verify(request) : settings(request);
            window.__SGS_TOOLBOX_MOBILE_SKIN_REQUEST__ = ({ url, limit, range, sha256 }, signal) => new Promise((resolve, reject) => {
              const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, "0")).join("");
              const finish = () => {
                window.removeEventListener("message", receive);
                signal == null ? void 0 : signal.removeEventListener("abort", cancel);
              };
              const cancel = () => {
                finish();
                window.postMessage({ type: "sgs-toolbox-mobile-skin-request", id, cancel: true }, location.origin);
                reject(new Error("\u79FB\u52A8\u7248\u76AE\u80A4\u8D44\u6E90\u4E0B\u8F7D\u5DF2\u53D6\u6D88"));
              };
              const receive = (event) => {
                var _a2;
                if (event.source !== window || event.origin !== location.origin || ((_a2 = event.data) == null ? void 0 : _a2.type) !== "sgs-toolbox-mobile-skin-result" || event.data.id !== id) return;
                finish();
                if (event.data.error) reject(new Error(event.data.error));
                else resolve(event.data.bytes);
              };
              if (signal == null ? void 0 : signal.aborted) {
                reject(new Error("\u79FB\u52A8\u7248\u76AE\u80A4\u8D44\u6E90\u4E0B\u8F7D\u5DF2\u53D6\u6D88"));
                return;
              }
              window.addEventListener("message", receive);
              signal == null ? void 0 : signal.addEventListener("abort", cancel, { once: true });
              window.postMessage({ type: "sgs-toolbox-mobile-skin-request", id, url, limit, range, sha256 }, location.origin);
            });
            window.__SGS_TOOLBOX_GITHUB_ASSET__ = window.__SGS_TOOLBOX_MOBILE_SKIN_REQUEST__;
            window.__SGS_TOOLBOX_ALIPAY_REQUEST__ = (options) => {
              const id = Date.now() + ":" + Math.random();
              let done = false;
              const finish = () => {
                done = true;
                clearTimeout(timer);
                window.removeEventListener("message", receive);
              };
              const receive = (event) => {
                var _a2;
                if (done || event.source !== window || event.origin !== location.origin || ((_a2 = event.data) == null ? void 0 : _a2.type) !== "sgs-toolbox-alipay-result" || event.data.id !== id) return;
                finish();
                if (event.data.error) options.onerror({ message: String(event.data.error).replace(/^Error invoking remote method [^:]+: (?:Error: )?/, "") });
                else options.onload(event.data.result);
              };
              const timer = setTimeout(() => {
                finish();
                options.ontimeout();
              }, 15e3);
              window.addEventListener("message", receive);
              window.postMessage({ type: "sgs-toolbox-alipay-request", id, url: options.url }, location.origin);
              return { abort() {
                if (!done) {
                  finish();
                  options.onabort();
                }
              } };
            };
            window.__SGS_TOOLBOX_SCRIPT_UPDATE__ = (action) => new Promise((resolve, reject) => {
              const id = Date.now() + ":" + Math.random();
              const finish = (event) => {
                var _a2;
                if (event.source !== window || ((_a2 = event.data) == null ? void 0 : _a2.type) !== "sgs-toolbox-update-result" || event.data.id !== id) return;
                clearTimeout(timer);
                window.removeEventListener("message", finish);
                if (event.data.error) reject(new Error(event.data.error));
                else resolve(event.data.result);
              };
              const timer = setTimeout(() => {
                window.removeEventListener("message", finish);
                reject(new Error("\u811A\u672C\u66F4\u65B0\u54CD\u5E94\u8D85\u65F6\uFF0C\u8BF7\u91CD\u8BD5\u68C0\u67E5\u66F4\u65B0\u72B6\u6001"));
              }, 1e5);
              window.addEventListener("message", finish);
              window.postMessage({ type: "sgs-toolbox-update-request", id, action }, window.location.origin);
            });
          }.toString() + ")(" + JSON.stringify(ACCESS_TIMEOUT_MS2) + ");\n";
          const reserved = reservation ? "window.__SGS_TOOLBOX_SECKILL_RESERVATION__ = " + JSON.stringify(reservation) + ";\n" : "";
          electron.webFrame.executeJavaScript(reserved + bridge + source + "\nvoid 0;").catch((error) => console.error("[\u5DE5\u5177\u7BB1\u5FAE\u7AEF]", error));
        } catch (error) {
          console.error("[\u5DE5\u5177\u7BB1\u5FAE\u7AEF]", error);
        }
      })();
    }
  });
  require_preload();
})();

"use strict";
(() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // microclient/account-pages.cjs
  var require_account_pages = __commonJS({
    "microclient/account-pages.cjs"(exports, module) {
      "use strict";
      var pages = {
        1: "https://web.sanguosha.com/login/air/client/h5/index",
        3: "https://my.4399.com/yxsgs/wd-home"
      };
      var kuaiwanRedirect = "http://web.kuaiwan.com/kwsgsn/index.html";
      var kuaiwanLogin = "https://www.kuaiwan.com/gamedir/8268000/loginexe/index.html";
      var nativeEntries = {
        5: kuaiwanLogin,
        9: "https://wan.baidu.com/microend?gameId=19793595"
      };
      function entryChannel(value) {
        try {
          const url = new URL(value);
          if (url.username || url.password) return 0;
          if (url.searchParams.getAll("t").length === 1 && /^\d+$/.test(url.searchParams.get("t"))) url.searchParams.delete("t");
          const id = Object.keys(nativeEntries).find((key) => nativeEntries[key] === url.href);
          return Number(id) || loginChannel(url);
        } catch (_) {
          return 0;
        }
      }
      function channelURL(id, source) {
        const url = id === 5 && source === kuaiwanRedirect ? kuaiwanLogin : source;
        return entryChannel(url) === id ? url : null;
      }
      function isBaiduMicroend(value) {
        try {
          const url = new URL(value);
          const games = url.searchParams.getAll("gameId");
          return url.origin === "https://wan.baidu.com" && !url.username && !url.password && url.pathname === "/microend" && games.length === 1 && games[0] === "19793595";
        } catch (_) {
          return false;
        }
      }
      function fitNativeLogin(channel, entry, matchBaidu) {
        if (window.top !== window || ![5, 9].includes(channel)) return;
        const baidu = channel === 9;
        const matches = () => baidu ? matchBaidu(location.href) : location.href === entry;
        if (!matches()) return;
        const selector = baidu ? ".game-microend-wrap" : "#wrapper";
        const [width, height] = baidu ? [1400, 820] : [1e3, 600];
        const style = document.createElement("style");
        const doc = document.documentElement;
        let current, frame;
        function update() {
          frame = 0;
          const root = document.querySelector(selector);
          if (!matches() || !root || !baidu && !root.querySelector("input[type=password]") || root.offsetWidth !== width || root.offsetHeight !== height) {
            style.remove();
            current = null;
            return;
          }
          const w = innerWidth, h = innerHeight;
          if (!w || !h) return;
          const scale = Math.min(Math.max(1, w / width, h / height), w / (baidu ? 720 : 820), h / (baidu ? 430 : 510));
          const top = baidu ? Math.max(0, (h - height * scale) / 2) : (h - height * scale) / 2;
          const css = "html,body{margin:0!important;overflow:hidden!important;height:100%!important;background-color:#191714!important}" + selector + "{position:fixed!important;left:50%!important;top:" + top + "px!important;margin:0!important;transform-origin:top center!important;transform:translateX(-50%) scale(" + scale + ")!important}";
          if (style.textContent !== css) style.textContent = css;
          if (!style.isConnected) (document.head || doc).append(style);
          if (current !== root) {
            current = root;
            window.scrollTo(0, 0);
          }
        }
        function schedule() {
          if (!frame) frame = requestAnimationFrame(update);
        }
        const observer = new MutationObserver(schedule);
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
        window.addEventListener("resize", schedule);
        window.addEventListener("popstate", schedule);
        window.addEventListener("pagehide", () => {
          observer.disconnect();
          cancelAnimationFrame(frame);
          window.removeEventListener("resize", schedule);
          window.removeEventListener("popstate", schedule);
          style.remove();
        }, { once: true });
        update();
      }
      var partnerClassicEntry = pages[3] + "#sgs-toolbox-classic-reentry";
      var ipc = {
        ready: "sgs-toolbox:accounts-ready:v1",
        autoSave: "sgs-toolbox:accounts-auto-save:v1",
        save: "sgs-toolbox:accounts-save:v1",
        fill: "sgs-toolbox:accounts-fill:v1",
        take: "sgs-toolbox:accounts-take:v1",
        result: "sgs-toolbox:accounts-result:v1",
        authenticated: "sgs-toolbox:accounts-authenticated:v1"
      };
      function loginChannel(value) {
        try {
          const url = new URL(value);
          if (url.username || url.password || url.searchParams.has("olCId")) return 0;
          if (url.searchParams.getAll("t").length === 1 && /^\d+$/.test(url.searchParams.get("t"))) url.searchParams.delete("t");
          for (const id of [5, 9]) if (url.href === nativeEntries[id]) return id;
          return Object.keys(pages).map(Number).find((id) => pages[id] === url.origin + url.pathname) || 0;
        } catch (_) {
          return 0;
        }
      }
      function validCredentials(value) {
        return value && typeof value.username === "string" && value.username.length <= 128 && !!value.username.trim() && !/[\u0000-\u001f\u007f]/.test(value.username) && typeof value.password === "string" && value.password.length > 0 && value.password.length <= 256;
      }
      function partnerServerEntry(win) {
        var _a;
        const entry = win.document.querySelector('#pane2 a.server_link[sid="1"][onclick*="join._play"]');
        if ((entry == null ? void 0 : entry.textContent.trim()) === "\u4E09\u56FD\u6740OL" && entry.getClientRects().length && typeof ((_a = win.join) == null ? void 0 : _a._play) === "function") return entry;
      }
      function resumePartnerSession(win, url, serverEntry) {
        if (win.top !== win.self || win.location.href !== url) return;
        const { document: document2 } = win;
        let timer;
        const stop = () => {
          win.clearInterval(timer);
          win.removeEventListener("pagehide", stop);
          document2.removeEventListener("pointerdown", stop, true);
          document2.removeEventListener("keydown", stop, true);
        };
        const deadline = Date.now() + 15e3;
        function check() {
          var _a, _b;
          if (Date.now() >= deadline || win.location.href !== url) {
            stop();
            return;
          }
          try {
            const entry = ((_b = (_a = win.UniLogin) == null ? void 0 : _a.getUid) == null ? void 0 : _b.call(_a)) && serverEntry(win);
            if (!entry) return;
            stop();
            entry.click();
          } catch (_) {
            stop();
          }
        }
        timer = win.setInterval(check, 250);
        win.addEventListener("pagehide", stop, { once: true });
        document2.addEventListener("pointerdown", stop, true);
        document2.addEventListener("keydown", stop, true);
        check();
      }
      module.exports = { ipc, loginChannel, entryChannel, channelURL, fitNativeLogin, isBaiduMicroend, validCredentials, partnerClassicEntry, partnerServerEntry, resumePartnerSession };
    }
  });

  // microclient/accounts-guest.cjs
  var require_accounts_guest = __commonJS({
    "microclient/accounts-guest.cjs"() {
      var { loginChannel, ipc, validCredentials, partnerServerEntry } = require_account_pages();
      function connect() {
        if (window.top !== window) return;
        const channel = loginChannel(location.href);
        if (!channel) return;
        const { ipcRenderer } = __require("electron");
        let pending = null;
        let expiry;
        let filling = false;
        let attempt;
        let autoSave = false;
        const accountKey = (value) => typeof value === "string" ? value.trim().toLowerCase() : "";
        const clear = () => {
          clearTimeout(expiry);
          pending = null;
        };
        function capture(fields2, source) {
          if (filling || !autoSave || loginChannel(location.href) !== channel) return;
          clear();
          if (!visible(fields2.password) || !visible(fields2.username)) return;
          const credentials = { username: fields2.username.value.trim(), password: fields2.password.value };
          if (!validCredentials(credentials)) return;
          attempt = null;
          pending = { credentials, source, start: performance.now() };
          expiry = setTimeout(clear, 5 * 60 * 1e3);
        }
        function save() {
          if (!pending || !autoSave || loginChannel(location.href) !== channel) return;
          const { credentials } = pending;
          clear();
          try {
            ipcRenderer.sendSync(ipc.save, credentials);
          } catch (_) {
          }
        }
        function fields(doc, ids) {
          const [form, username, password, submit] = ids.map((id) => doc.getElementById(id));
          if (!form || !username || (password == null ? void 0 : password.type) !== "password" || !submit || username.form !== form || password.form !== form || submit.form !== form) return null;
          return { form, username, password, submit };
        }
        const visible = (element) => !!(element == null ? void 0 : element.getClientRects().length);
        const officialFields = () => fields(document, ["SGS_login-form", "SGS_login-account", "SGS_login-password", "SGS_login-btn"]);
        function watchForm(doc, getFields, source) {
          let enterTarget, controlSubmitted = false;
          const listen = (event) => {
            if (!event.isTrusted || filling || event.isComposing || event.repeat || !autoSave) return;
            if (event.type.startsWith("key") && event.key !== "Enter") return;
            const form = getFields();
            if (!form) return;
            if (event.type === "click" ? !form.submit.contains(event.target) : event.type === "submit" ? event.target !== form.form : ![form.password, form.username, form.submit].includes(event.target)) return;
            if (source && partnerDocument() !== doc) return;
            if (event.type === "keyup" && event.target === enterTarget) {
              enterTarget = null;
              return;
            }
            if (event.type === "keydown") enterTarget = event.target;
            if (event.type === "submit") {
              if (attempt || pending || controlSubmitted) return;
            } else {
              controlSubmitted = true;
              setTimeout(() => {
                controlSubmitted = false;
              }, 0);
            }
            capture(form, source);
          };
          for (const name of ["click", "keydown", "keyup", "submit"]) doc.addEventListener(name, listen, true);
          doc.addEventListener("input", (event) => {
            if (!event.isTrusted) return;
            const form = getFields();
            if (form && (event.target === form.username || event.target === form.password)) {
              enterTarget = null;
              clear();
              attempt = null;
            }
          }, true);
        }
        function watchOfficial() {
          watchForm(document, officialFields);
          document.addEventListener("click", (event) => {
            var _a, _b;
            if (!event.isTrusted) return;
            if ((_b = (_a = event.target).closest) == null ? void 0 : _b.call(_a, "#toggleThirdLogin, #sgsRegBtn, #thirdLoginPop, #sgsSmsPop")) {
              clear();
              attempt = null;
            }
          }, true);
          const setItem = Storage.prototype.setItem;
          Storage.prototype.setItem = function(key, value) {
            const result = Reflect.apply(setItem, this, arguments);
            if (key === "SGS_LASTLOGIN_ACCOUNT1" && this === localStorage) {
              if (pending) {
                if (accountKey(value) === accountKey(pending.credentials.username)) save();
                else clear();
              }
              if (attempt) {
                if (accountKey(value) === accountKey(attempt.username)) {
                  try {
                    ipcRenderer.sendSync(ipc.authenticated, attempt.id);
                  } catch (_) {
                  }
                }
                attempt = null;
              }
            }
            return result;
          };
        }
        const partnerOrigin = "https://ptlogin.4399.com";
        function partnerDocument(requireVisible = true) {
          const iframe = document.getElementById("popup_login_frame");
          if (!iframe || requireVisible && !visible(iframe)) return null;
          try {
            const doc = iframe.contentDocument;
            const url = new URL(doc.URL);
            if (url.origin === partnerOrigin && url.pathname === "/ptlogin/loginFrame.do" && url.searchParams.get("appId") === "sgs" && url.searchParams.get("gameId") === "wd") return doc;
          } catch (_) {
          }
          return null;
        }
        function partnerFields(doc = partnerDocument()) {
          const form = doc && fields(doc, ["login_form", "username", "j-password", "j-login-submit-btn"]);
          if (!form) return null;
          try {
            const action = new URL(form.form.action);
            return action.origin === partnerOrigin && action.pathname === "/ptlogin/login.do" && form.form.method === "post" ? form : null;
          } catch (_) {
            return null;
          }
        }
        const watched = /* @__PURE__ */ new WeakSet();
        const frames = /* @__PURE__ */ new WeakSet();
        let sdk;
        function watchPartnerFrame() {
          var _a, _b;
          const iframe = document.getElementById("popup_login_frame");
          if (iframe && !frames.has(iframe)) {
            frames.add(iframe);
            iframe.addEventListener("load", watchPartnerFrame);
          }
          const doc = partnerDocument(false);
          if (doc && !watched.has(doc)) {
            watched.add(doc);
            watchForm(doc, () => partnerFields(doc), doc.defaultView);
          }
          if (sdk === window.UniLogin || typeof ((_a = window.UniLogin) == null ? void 0 : _a.loginPostHandle) !== "function" || typeof ((_b = window.UniLogin) == null ? void 0 : _b.defaultPostLogin) !== "function") return;
          sdk = window.UniLogin;
          const handle = sdk.loginPostHandle;
          const postLogin = sdk.defaultPostLogin;
          sdk.loginPostHandle = function(params) {
            if (pending && (params == null ? void 0 : params.source) !== "4399") clear();
            if (pending && fromPasswordResponse(pending.source)) pending.accepted = true;
            const result = Reflect.apply(handle, this, arguments);
            confirmPartner();
            return result;
          };
          sdk.defaultPostLogin = function(isRegistration) {
            if (isRegistration) clear();
            else confirmPartner();
            return Reflect.apply(postLogin, this, arguments);
          };
        }
        function confirmPartner() {
          var _a, _b, _c;
          if (!pending) return;
          try {
            const current = window.UniLogin;
            const uid = (_a = current == null ? void 0 : current.getUid) == null ? void 0 : _a.call(current);
            if (!uid || uid === "0") return;
            const name = accountKey(String(((_b = current.getUname) == null ? void 0 : _b.call(current)) ?? ""));
            if (name && name !== accountKey(pending.credentials.username)) {
              clear();
              return;
            }
            if (pending.accepted || name && fromPasswordResponse(pending.source) && ((_c = current.getUserLoginType) == null ? void 0 : _c.call(current)) === "4399") save();
          } catch (_) {
          }
        }
        function fromPasswordResponse(source) {
          try {
            const url = new URL(source.location.href);
            return url.origin === partnerOrigin && url.pathname === "/ptlogin/login.do";
          } catch (_) {
            return false;
          }
        }
        function watchPartner() {
          new MutationObserver(watchPartnerFrame).observe(document, { childList: true, subtree: true });
          window.addEventListener("load", watchPartnerFrame, true);
          window.addEventListener("message", (event) => {
            var _a;
            const message = event.data;
            if (pending && event.isTrusted && event.origin === partnerOrigin && event.source === pending.source && (message == null ? void 0 : message.type) === "UniLogin.loginPostHandle" && ((_a = message.params) == null ? void 0 : _a.source) === "4399") {
              pending.accepted = true;
              queueMicrotask(confirmPartner);
            }
          }, true);
          document.addEventListener("click", (event) => {
            var _a, _b;
            if (event.isTrusted && ((_b = (_a = event.target).closest) == null ? void 0 : _b.call(_a, "#phoneLoginSelector, #qrLoginSelector, #regSelector, .loginout"))) clear();
          }, true);
          watchPartnerFrame();
        }
        function desktopFields() {
          const kw = channel === 5;
          const form = document.querySelector(kw ? "#wrapper" : ".microend-login #pass-merge-module form.pass-form");
          const username = form == null ? void 0 : form.querySelector(kw ? "#username" : 'input[name="userName"], input.pass-text-input-userName');
          const password = form == null ? void 0 : form.querySelector(kw ? "#password" : 'input[name="password"], input.pass-text-input-password');
          const submit = form == null ? void 0 : form.querySelector(kw ? "#go_play" : ".pass-button-submit");
          if (visible(username) && (password == null ? void 0 : password.type) === "password" && visible(password) && visible(submit)) {
            return { form, username, password, submit };
          }
        }
        function desktopSuccess() {
          if (attempt) {
            const { id } = attempt;
            attempt = null;
            try {
              ipcRenderer.sendSync(ipc.authenticated, id);
            } catch (_) {
            }
          } else save();
        }
        function watchDesktop() {
          watchForm(document, desktopFields);
          if (channel === 5) {
            const check = (entries) => {
              const submit = attempt || pending;
              if (submit && entries.some((entry) => entry.startTime >= submit.start && entry.initiatorType === "xmlhttprequest" && entry.name.startsWith("https://www.kuaiwan.com/gameapi/page/start/?"))) desktopSuccess();
            };
            const observer = new PerformanceObserver((list) => check(list.getEntries()));
            observer.observe({ entryTypes: ["resource"] });
            window.addEventListener("pagehide", () => {
              check(observer.takeRecords());
              observer.disconnect();
            }, { once: true });
          } else {
            document.addEventListener("click", (event) => {
              var _a, _b;
              if ((_b = (_a = event.target).closest) == null ? void 0 : _b.call(_a, ".pass-sms-btn,.mock-to-smg-link,.tang-pass-footerBarQrcode,.tang-pass-footerBarULogin,.pass-sms-link-back")) {
                clear();
                attempt = null;
              }
            }, true);
            const observer = new MutationObserver(() => {
              if ((attempt || pending) && !document.querySelector(".microend-login") && visible(document.querySelector(".game-microend-wrap .area-right .server-item"))) desktopSuccess();
            });
            observer.observe(document, { childList: true, subtree: true });
            window.addEventListener("pagehide", () => observer.disconnect(), { once: true });
          }
        }
        function fillField(input, value) {
          input.value = value;
          input.dispatchEvent(new input.ownerDocument.defaultView.Event("input", { bubbles: true }));
        }
        function acceptAgreement(form) {
          const agreement = channel === 1 ? document.getElementById("SGS_userProto") : [...form.querySelectorAll('input[type="checkbox"]')].find((input) => [...input.labels || []].some((label) => {
            const text = label.textContent;
            return /同意.*(?:用户协议|服务协议|隐私政策)/s.test(text) && !/推广|营销|订阅|记住密码/.test(text);
          }));
          if ((agreement == null ? void 0 : agreement.type) !== "checkbox" || !visible(agreement.parentElement) || agreement.checked) return true;
          agreement.click();
          return agreement.checked;
        }
        async function enterPartner(id, username) {
          var _a, _b, _c, _d;
          for (let i = 0; i < 120 && loginChannel(location.href) === 3; i++) {
            const nativeUser = ((_b = (_a = window.UniLogin) == null ? void 0 : _a.getUid) == null ? void 0 : _b.call(_a)) && ((_d = (_c = window.UniLogin) == null ? void 0 : _c.getUname) == null ? void 0 : _d.call(_c));
            if (nativeUser && String(nativeUser).toLowerCase() !== username.toLowerCase()) return;
            if (nativeUser) {
              const entry = partnerServerEntry(window);
              if (entry) {
                if (ipcRenderer.sendSync(ipc.authenticated, id)) entry.click();
                return;
              }
            }
            await new Promise((resolve) => setTimeout(resolve, 500));
          }
        }
        async function fill(credentials, id) {
          var _a, _b, _c, _d, _e, _f, _g;
          clear();
          let form;
          if (channel === 5 || channel === 9) {
            let switched = false;
            for (let i = 0; i < 65 && loginChannel(location.href) === channel; i++) {
              form = desktopFields();
              if (form) break;
              if (channel === 9 && !switched) {
                const toggle = document.querySelector(".microend-login .tang-pass-footerBarULogin, .microend-login .pass-sms-link-back");
                if (visible(toggle)) {
                  switched = true;
                  toggle.click();
                }
              }
              await new Promise((resolve) => setTimeout(resolve, 100));
            }
          } else if (channel === 1) {
            form = officialFields();
            for (let i = 0; i < 45 && !form && loginChannel(location.href) === channel; i++) {
              await new Promise((resolve) => setTimeout(resolve, 100));
              form = officialFields();
            }
            if (["thirdLoginPop", "sgsSmsPop", "sgsRegPop"].some((id2) => visible(document.getElementById(id2)))) return "form";
          } else {
            if ((_b = (_a = window.UniLogin) == null ? void 0 : _a.getUid) == null ? void 0 : _b.call(_a)) {
              if (String((_d = (_c = window.UniLogin).getUname) == null ? void 0 : _d.call(_c)).toLowerCase() !== credentials.username.trim().toLowerCase()) return "signed-in";
              void enterPartner(id, credentials.username.trim()).catch(() => {
              });
              return "submitted";
            }
            form = partnerFields();
            if (!form && typeof ((_e = window.UniLogin) == null ? void 0 : _e.showPopupUsernameLogin) === "function") {
              window.UniLogin.showPopupUsernameLogin();
              for (let i = 0; i < 50 && !form; i++) {
                await new Promise((resolve) => setTimeout(resolve, 120));
                form = partnerFields();
              }
            }
          }
          if (!form || !visible(form.form) || !visible(form.password) || loginChannel(location.href) !== channel) return "form";
          if (channel === 3 && (partnerDocument() !== form.form.ownerDocument || ((_g = (_f = window.UniLogin) == null ? void 0 : _f.getUid) == null ? void 0 : _g.call(_f)))) return "form";
          if (!acceptAgreement(form.form)) return "agreement";
          const account = credentials.username.trim();
          fillField(form.username, account);
          fillField(form.password, credentials.password);
          if (channel !== 3) attempt = { id, username: account, start: performance.now() };
          filling = true;
          try {
            form.submit.click();
          } finally {
            filling = false;
          }
          if (channel === 3) void enterPartner(id, account).catch(() => {
          });
          return "submitted";
        }
        if (channel === 1) watchOfficial();
        else if (channel === 3) watchPartner();
        else watchDesktop();
        window.addEventListener("pagehide", () => {
          clear();
          attempt = null;
        });
        ipcRenderer.on(ipc.autoSave, (_, enabled) => {
          autoSave = enabled === true;
          if (!autoSave) clear();
        });
        ipcRenderer.on(ipc.fill, async (_, id) => {
          if (loginChannel(location.href) !== channel) return;
          let status = "form";
          try {
            const credentials = await ipcRenderer.invoke(ipc.take, id);
            if (validCredentials(credentials)) status = await fill(credentials, id);
          } catch (_2) {
          }
          ipcRenderer.send(ipc.result, id, status);
        });
        autoSave = ipcRenderer.sendSync(ipc.ready) === true;
      }
      try {
        connect();
      } catch (_) {
      }
    }
  });
  require_accounts_guest();
})();
