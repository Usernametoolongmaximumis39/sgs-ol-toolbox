import { isReplayCandidate } from './reader.js';
import { requestNative } from '../../../shared/request-native.js';

function nativeBytes(buffer) {
  if (ArrayBuffer.isView(buffer)) return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  if (Object.prototype.toString.call(buffer) === '[object ArrayBuffer]') return new Uint8Array(buffer);
  return null;
}

// The classic page invokes this callback after its native local file picker reads
// the file. Preserve its original receiver and arguments on the pass-through.
export function connectNativeReplay(ctx, enqueue, importGeneration = () => 0) {
  const { window: win, document: doc, scope } = ctx;
  const account = () => ctx.native?.account?.()?.id;
  let selection = 0;
  let input, restoreAccept, restoreCallback, wrapper;
  const refresh = () => {
    const nextInput = doc.getElementById('inputFile');
    if (input !== nextInput) {
      restoreAccept?.();
      restoreAccept = undefined;
      input = nextInput;
    }
    if (input?.type === 'file' && !input.accept.toLowerCase().split(',').some(part => part.trim() === '.sip')) {
      restoreAccept?.();
      const target = input;
      const previous = target.getAttribute('accept');
      const updated = previous ? `${previous},.sip` : '.sgs,.sip';
      target.setAttribute('accept', updated);
      restoreAccept = scope.add(() => {
        if (target.getAttribute('accept') !== updated) return;
        if (previous === null) target.removeAttribute('accept');
        else target.setAttribute('accept', previous);
      });
    }
    const callback = win.PlayLocalRecord;
    if (callback === wrapper) return;
    restoreCallback?.();
    restoreCallback = undefined;
    wrapper = undefined;
    if (typeof callback !== 'function') return;
    restoreCallback = scope.patch(win, 'PlayLocalRecord', original => function (...args) {
      const id = ++selection, name = args[1];
      const stock = () => Reflect.apply(original, this, args);
      if (typeof name !== 'string' || !/\.(sip|sgs)$/i.test(name)) return stock();
      const inspect = () => {
        const bytes = nativeBytes(args[0]);
        if (!bytes || !isReplayCandidate(bytes)) return stock();
        enqueue(() => bytes, name, stock);
      };
      if (!ctx.permissions || ctx.permissions.has?.('files')) return inspect();
      const owner = account(), scene = ctx.game.getScene?.(), proxy = ctx.game.getServerProxy?.();
      const generation = importGeneration(), callback = wrapper;
      const current = () => !scope.closed && selection === id && generation === importGeneration()
        && win.PlayLocalRecord === callback && owner === account()
        && scene === ctx.game.getScene?.() && proxy === ctx.game.getServerProxy?.();
      // Don't even inspect the header before approval. Leave ordinary local
      // recordings to the game's own player if the plugin cannot read them.
      void (async () => {
        try {
          const accepted = await requestNative(ctx, 'files', '读取刚选择的本地录像，识别并播放三国斗地主对局。', () => {
            if (current()) inspect();
            return true;
          });
          if (!accepted && /\.sgs$/i.test(name) && current()) stock();
        } catch { if (current()) ctx.notify?.('无法打开本地录像。'); }
      })();
    });
    wrapper = win.PlayLocalRecord;
  };
  refresh();
  scope.add(ctx.game.onSceneChange?.(refresh));
  // Recheck at the exact picker, whose DOM may be added after the userscript.
  scope.listen(doc, 'click', event => {
    if (event.target?.id === 'inputFile') { selection++; refresh(); }
  }, true);
}
