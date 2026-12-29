import { createIcon } from '../icons.js';
import { symbol } from './controls.js';
import palette from './palette.css';
import layout from './shell.css';
import surface from './surface.css';

export function mountStudioFrame({ host, shadow, fitHUD }, beta) {
  const doc = host.ownerDocument;
  const styles = doc.createElement('style');
  styles.textContent = palette + layout + surface;
  shadow.append(styles);

  const mark = shadow.querySelector('.brand .mark');
  mark.replaceChildren(createIcon(doc, symbol('layers')));
  const brand = shadow.querySelector('.brand-name');
  const title = doc.createElement('span');
  title.className = 'st-brand';
  title.textContent = beta ? '测试版' : '工具箱';
  if (beta) {
    title.style.cssText = 'display:inline-flex;white-space:nowrap;color:var(--gold);font-size:13px;letter-spacing:0';
    brand.style.minWidth = '40px';
  }
  brand.prepend(title);
  const update = shadow.querySelector('.brand [data-update-hint]');
  if (update) brand.after(update);
  shadow.querySelector('.footer').before(shadow.querySelector('.nav'));
  host.setAttribute('data-studio', '');
  host.dataset.uiPlan = 'core';
  fitHUD(true);
}
