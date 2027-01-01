// MFt / V4t reserve the right edge of SetActualSize for their own magnifier.
// Older search fields only contain an input and need the existing toolbar toggle.
export function nativeSearchButton(view) {
  const button = view.searchBtn;
  return button && !button.destroyed && button.visible !== false && typeof button.on === 'function' ? button : null;
}

export function layoutSkinSearch(view, state) {
  const x = state.group === 'quality' ? 508 : 477;
  view.pos(x, 12);
  view.SetActualSize?.((nativeSearchButton(view) ? 713 : 678) - x, 24);
  view.maxChars = 40;
  view.visible = state.searchOpen;
}

const searchAttributes = {
  type: 'search', name: 'sgs-skin-search', autocomplete: 'off', enterkeyhint: 'search',
  'aria-label': '搜索武将、皮肤或画师', 'data-lpignore': 'true', 'data-1p-ignore': 'true',
  'data-bwignore': 'true', 'data-form-type': 'other',
};

function autofilled(field) {
  for (const selector of [':autofill', ':-webkit-autofill']) {
    try { if (field.matches?.(selector)) return true; } catch { /* older Chromium */ }
  }
  return false;
}

// Laya reuses one HTML input for chat, login and search, and on Android can
// replace it on every focus. Only claim it while this exact text field edits.
export function protectSkinSearch(view, state, patch) {
  const input = view.searchInput?.textField ?? view.searchInput;
  if (typeof input?._focusIn !== 'function' || typeof input._focusOut !== 'function') return;
  const previousType = input.type;
  let release, guard;
  function attach() {
    release?.();
    const field = input.nativeInput;
    if (!field?.setAttribute || (field.target && field.target !== input)) return;
    const saved = Object.entries(searchAttributes).map(([key, value]) => [key, value, field.getAttribute(key)]);
    for (const [key, value] of saved) field.setAttribute(key, value);
    let edited = state.query;
    // Suppress browser autofill and bare synthetic fill events before the Laya
    // input listener can use their value as a query. Keep IME and paste intact.
    guard = event => {
      if (field.target && field.target !== input) return;
      const synthetic = event?.isTrusted === false && !event.inputType && !event.isComposing;
      // Some password managers assign .value without dispatching input.
      // Do not allow a later change/blur to import such a value into Laya.
      if (!autofilled(field) && !synthetic) {
        if (event?.type === 'input') edited = field.value;
        if (field.value === edited || field.value === state.query) return;
      }
      field.value = state.query;
      event?.stopImmediatePropagation();
    };
    const options = { capture: true };
    for (const type of ['input', 'change']) field.addEventListener(type, guard, options);
    release = () => {
      for (const type of ['input', 'change']) field.removeEventListener(type, guard, options);
      for (const [key, value, old] of saved) {
        // Laya sets the new DOM type itself on the next focus. Reinstating a
        // prior password type while the search value is still present is unsafe.
        if (key === 'type' || field.getAttribute(key) !== value) continue;
        if (old == null) field.removeAttribute(key);
        else field.setAttribute(key, old);
      }
      release = guard = null;
    };
  }
  input.type = 'search';
  const focusIn = patch(input, '_focusIn', function (...args) {
    attach();
    try { return Reflect.apply(focusIn, this, args); }
    catch (error) { release?.(); throw error; }
  });
  const focusOut = patch(input, '_focusOut', function (...args) {
    guard?.();
    release?.();
    return Reflect.apply(focusOut, this, args);
  });
  if (input.focus) attach();
  return () => {
    guard?.();
    if (!input.destroyed && input.focus) input.focus = false;
    release?.();
    if (!input.destroyed && input.type === 'search') input.type = previousType;
  };
}
