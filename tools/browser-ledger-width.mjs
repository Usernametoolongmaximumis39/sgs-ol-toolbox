import assert from 'node:assert/strict';

// Studio sizes the shell separately. Resizing just the host clips a wide
// panel in the screenshot without exercising the narrow layout.
export async function setLedgerWidth(host, width) {
  const actual = await host.evaluate((node, width) => {
    const shell = node.shadowRoot.querySelector('.shell');
    node.style.width = shell.style.width = width + 'px';
    return [node, shell].map(element => element.getBoundingClientRect().width);
  }, width);
  assert.deepEqual(actual, [width, width], 'ledger host and shell width');
}
