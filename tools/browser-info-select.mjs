// A core panel can already be selected when an info plugin finishes loading.
export async function selectInfoPlugin(host, id) {
  const tab = host.locator(`[data-plugin-toggle="${id}"]`);
  await tab.waitFor({ state: 'attached' });
  if (await tab.getAttribute('aria-current') === 'true') return;
  if (!await tab.isVisible()) await host.locator('.st-choose').click();
  await tab.click();
}
