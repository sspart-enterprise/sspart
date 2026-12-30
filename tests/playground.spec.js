// The charts playground: every switch, starting point and link does what it says, on every screen.
const { test, expect } = require('@playwright/test');

const chart = page => page.locator('.pg-chart canvas').first();
const open = async (page, hash = '') => {
  await page.goto('/playground.html' + hash);
  await expect(chart(page)).toBeVisible({ timeout: 20000 });
};
const narrow = page => page.viewportSize().width <= 900;
/** The options: beside the chart, or in a sheet on a small screen. */
const options = async page => {
  if (narrow(page) && !(await page.locator('.pg-options').isVisible())) await page.locator('#features').click();
  await expect(page.locator('.pg-options')).toBeVisible();
};
const shut = async page => { if (narrow(page)) { await page.keyboard.press('Escape'); await expect(page.locator('.pg-options')).toHaveCount(0); } };
const flip = async (page, name) => { await options(page); await page.locator('.pg-options').getByLabel(name, { exact: true }).click(); };
const button = (page, name) => page.locator('.pg-chart').getByRole('button', { name, exact: true });

let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
});
test.afterEach(() => { if (!test.info().title.includes('cannot load')) expect(errors, 'console errors').toEqual([]); });

test('the chart opens with its SSPART mark, and the page never scrolls sideways', async ({ page }) => {
  await open(page);
  await expect(page.locator('.pg-chart a[href^="https://sspart-enterprise.com"]').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('each switch takes its part away and brings it back', async ({ page }) => {
  test.skip(page.viewportSize().width < 1200, 'a narrow toolbar keeps these in menus');
  await open(page);
  for (const [name, part] of [['Indicators', 'Indicators'], ['Drawing tools', 'Trend line'], ['Compare symbols', 'Compare or add symbol'], ['Script editor', 'Script editor'], ['Ask AI', 'Ask AI'], ['Alerts', 'Add alert'], ['Order book', 'Order book'], ['Option chain', 'Option chain'], ['Watchlist', 'Watchlist'], ['Bar replay', 'Bar replay'], ['Chart settings', 'Chart settings'], ['Templates', 'Indicator templates'], ['Save as image', 'Snapshot']]) {
    await expect(button(page, part).first(), name).toBeVisible();
    await flip(page, name);
    await expect(button(page, part), `${name} off`).toHaveCount(0);
    await flip(page, name);
    await expect(button(page, part).first(), `${name} on again`).toBeVisible();
  }
  await flip(page, 'Orders on the chart');
  await expect(page.locator('.pg-chart').getByRole('button', { name: /^Buy/ })).toHaveCount(0);
  await expect(page.locator('.pg-options').getByLabel('One-click orders', { exact: true })).toBeDisabled();
});

test('a switch keeps the symbol and the choice goes into the link', async ({ page }) => {
  await open(page, '#start=investor');
  await flip(page, 'Company events');
  await expect.poll(() => page.evaluate(() => location.hash)).toContain('events');
  await shut(page);
  await expect(page.locator('.pg-chart').getByText('KELP').first()).toBeVisible();
});

test('a link brings the same choices back, and nonsense in one is ignored', async ({ page }) => {
  await open(page, '#start=trader&country=de&theme=dark&charts=4&type=area');
  await options(page);
  await expect(page.locator('.pg-options')).toContainText('Active trader');
  await expect(page.locator('.pg-options')).toContainText('Germany');
  await expect(page.locator('.pg-options')).toContainText('4 charts');
  await expect(page.locator('.pg-options')).toContainText('Area');
  await expect(page.locator('.pg-options').getByLabel('Dark', { exact: true })).toBeChecked();
  expect(await page.evaluate(() => location.hash)).toBe('#start=trader&country=de&theme=dark&charts=4&type=area');
  await page.goto('about:blank');
  await open(page, '#start=constructor&off=<img>&country=__proto__&charts=99&type=x');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
});

for (const start of ['simple', 'investor', 'trader', 'options']) test(`the ${start} starting point opens`, async ({ page }) => {
  await open(page, `#start=${start}`);
  if (start === 'simple') await expect(button(page, 'Indicators')).toHaveCount(0);
});

test('the code follows the switches and can be copied', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.__copied = t; } } }));
  await open(page);
  await flip(page, 'Bar replay');
  await page.getByRole('button', { name: 'Get the code' }).click();
  await expect(page.locator('.pg-code')).toContainText('replay: false');
  await page.getByRole('button', { name: 'Copy code' }).click();
  expect(await page.evaluate(() => window.__copied)).toContain('<SspartTradingChart');
});

test('nothing is kept on the device', async ({ page }) => {
  await open(page);
  await flip(page, 'Dark');
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, '']);
});

test('if the chart cannot load, the page says so and offers another try', async ({ page }) => {
  await page.route('**/vendor/playground/main.js*', r => r.abort());
  await page.goto('/playground.html');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});
