import { officialEntryPage } from './official-entry-page.js';

const maskProperty = '-webkit-text-security';
const restoreMask = Symbol.for('sgs.ol.toolbox.restore-input-mask');
const editingAttributes = ['spellcheck', 'autocapitalize', 'autocorrect'];
const clipboardEvents = ['copy', 'cut', 'dragstart'];
const blockCopy = event => event.preventDefault();

export function installGameInputPrivacy(win, scope) {
  if (officialEntryPage(win) !== 'game' || !win.CSS?.supports(maskProperty, 'disc')) return;
  const { HTMLInputElement, HTMLTextAreaElement, document } = win;
  const nativeType = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'type');

  function mask(field) {
    if (field[restoreMask]) return;
    const attributes = editingAttributes.map(name => [name, field.getAttribute(name)]);
    const previousMask = field.style.getPropertyValue(maskProperty);
    const previousPriority = field.style.getPropertyPriority(maskProperty);
    field[restoreMask] = () => {
      delete field[restoreMask];
      field.style.setProperty(maskProperty, previousMask, previousPriority);
      for (const [name, value] of attributes) {
        if (value === null) field.removeAttribute(name);
        else field.setAttribute(name, value);
      }
      for (const event of clipboardEvents) field.removeEventListener(event, blockCopy, true);
    };
    field.style.setProperty(maskProperty, 'disc');
    field.spellcheck = false;
    field.setAttribute('autocapitalize', 'off');
    field.setAttribute('autocorrect', 'off');
    for (const event of clipboardEvents) field.addEventListener(event, blockCopy, true);
  }

  function bind() {
    const Input = win.Laya?.Input;
    if (typeof Input?.prototype?._focusIn !== 'function') return false;
    scope.patch(Input.prototype, '_focusIn', original => function (...args) {
      const field = this.nativeInput;
      const shared = Input.input;
      if (!(shared instanceof HTMLInputElement) || !(field === shared || field instanceof HTMLTextAreaElement)) {
        return Reflect.apply(original, this, args);
      }
      field.autocomplete = 'off';
      if (this.type !== 'password') {
        field[restoreMask]?.();
        return Reflect.apply(original, this, args);
      }

      // Laya writes the HTML type inside _focusIn, before its focus handlers.
      // Keep the Laya type so the canvas still masks the value after editing.
      const ownType = Object.getOwnPropertyDescriptor(shared, 'type');
      Object.defineProperty(shared, 'type', {
        ...nativeType,
        set(value) { nativeType.set.call(this, value === 'password' ? 'text' : value); },
      });
      try {
        mask(field);
        return Reflect.apply(original, this, args);
      }
      finally {
        if (ownType) Object.defineProperty(shared, 'type', ownType);
        else delete shared.type;
      }
    });
    scope.add(() => {
      for (const field of [Input.input, Input.area]) {
        const restore = field?.[restoreMask];
        if (!restore) continue;
        if (field === document.activeElement) {
          // Keep the value masked while the player is still editing.
          field.addEventListener('blur', () => {
            win.queueMicrotask(() => { if (!field.isConnected && field[restoreMask] === restore) restore(); });
          }, { once: true });
        } else if (!field.isConnected) restore();
      }
    });
    return true;
  }

  if (!bind()) {
    const timer = scope.interval(() => { if (bind()) clearInterval(timer); }, 100);
  }
}
