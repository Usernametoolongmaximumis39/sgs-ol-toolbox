// The dev loader serializes this function into the page realm. Only record
// fixed milestones, never URLs, query strings, request data or responses.
export function traceOlEntry(win, step) {
  const key = 'sgstoolbox:dev:ol-route:v1';
  const labels = {
    dedicated: 'OL 专用页', selector: '统一选版页', ready: '选版已就绪', webClassic: '已发网页经典请求（210002）',
    skipped: '沿用原请求', unavailable: '无导航监听', classicTarget: '目标经典', otherTarget: '其他目标',
    miniTarget: '目标互通', locked: '导航不可取消', intercepted: '导航前改道',
    redirected: '浏览器报告重定向', mini: '互通文档', early: '文档启动改道',
    manual: '手动互通', lobby: '大厅补救', classic: '经典文档',
  };
  try {
    const at = Date.now();
    let steps = [];
    try {
      const saved = JSON.parse(win.sessionStorage.getItem(key));
      if (Number.isFinite(saved?.at) && at >= saved.at && at - saved.at < 120_000
        && Array.isArray(saved.steps) && saved.steps.length <= 16
        && saved.steps.every(id => typeof id === 'string' && Object.hasOwn(labels, id))) steps = saved.steps;
    } catch {}
    if (step === undefined) {
      win.sessionStorage.removeItem(key);
      return steps.at(-1) === 'classic' ? ['选版 ' + steps.map(id => labels[id]).join(' → ')] : [];
    }
    if (!Object.hasOwn(labels, step)) return;
    if ((step === 'dedicated' || step === 'selector')
      && !['intercepted', 'early', 'lobby'].includes(steps.at(-1))) steps = [];
    if (step === 'classic' && !steps.length) return;
    if (steps.at(-1) !== step) steps.push(step);
    win.sessionStorage.setItem(key, JSON.stringify({ at, steps: steps.slice(-16) }));
  } catch { return []; }
}
