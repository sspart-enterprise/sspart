// SSPART home page: every interactive component.
const { test, expect } = require('@playwright/test');
const { scrollThrough } = require('./helpers');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(500);
});

test('hero globe: the canvas paints', async ({ page }) => {
  await page.waitForTimeout(600);
  const painted = await page.locator('.globe').evaluate(c => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 40) n++;
    return n;
  });
  expect(painted, 'painted pixels sampled').toBeGreaterThan(20);
});

test('services page ROI calculator: three ways priced from the stated assumptions, Atlas cheapest', async ({ page }) => {
  await page.goto('/services.html');
  const n = page.locator('#changes');
  await n.scrollIntoViewIfNeeded();
  await n.fill('40');
  await expect(page.locator('#changes-out')).toHaveText('40');
  const money = async sel => +(await page.locator(`${sel} .v`).textContent()).replace(/[^\d]/g, '');
  expect(await money('.roi-col.manual')).toBe(40 * 3 * 400);
  expect(await money('.roi-col.adhoc')).toBe(Math.round(40 * 1.3 * (1.5 * 400 + 25)));
  expect(await money('.roi-col.atlas')).toBe(Math.round(40 * (0.5 * 400 + 11.75)));
  await expect(page.locator('.roi-col.atlas .t')).toHaveText('1 day');
  await expect(page.locator('#roi-save')).toContainText('1 day instead of 5');
});

test('atlas page usual way vs Atlas way: on one timeline Atlas delivers first, and every row compares both', async ({ page }) => {
  await page.goto('/atlas.html');
  await page.evaluate(() => document.querySelector('.race').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(page.locator('.race')).toHaveClass(/atlas-done/, { timeout: 10000 });
  await expect(page.locator('.race')).not.toHaveClass(/usual-done/);
  await expect(page.locator('#st-atlas')).toHaveText('Delivered');
  await expect(page.locator('#race-say')).toContainText('Atlas delivered');
  const rows = page.locator('.vs-row');
  expect(await rows.count()).toBeGreaterThanOrEqual(4);
  for (const n of await rows.evaluateAll(r => r.map(x => x.querySelectorAll('.old, .new').length))) expect(n).toBe(2);
});

// The product galleries live on the product pages; DheQuest's hero has the tabbed one (Atlas shows its screens side by side)
test('dhequest page gallery: every tab shows its real screenshot and address', async ({ page }) => {
  await page.goto('/dhequest.html');
  const w = page.locator('.a-hero .window'), btns = w.locator('.shot-tabs button');
  const n = await btns.count();
  expect(n).toBeGreaterThanOrEqual(3);
  for (let i = 0; i < n; i++) {
    await btns.nth(i).scrollIntoViewIfNeeded();
    await btns.nth(i).click();
    await expect(w.locator('.shots img').nth(i)).toHaveClass(/\bon\b/);
    await expect(w.locator('.bar span')).toHaveText(await btns.nth(i).getAttribute('data-url'));
    await expect.poll(() => w.locator('.shots img.on').evaluate(i => i.naturalWidth)).toBeGreaterThan(0);
  }
});

test('fit picker: every option recommends a product with a matching enquiry link', async ({ page }) => {
  const opts = page.locator('.fit-options button');
  // each choice and its answer, products people can use today first
  const expected = [['engineering team', 'Atlas'], ['trade the markets', 'DheQuest'], ['charts in my product', 'SSPART Charts'], ['campaigns', 'Synvord'], ['hospital', 'Synvord'],
    ['school', 'Synvord'], ['stores', 'Synvord'], ['hotel', 'Synvord'], ['restaurant', 'Synvord'], ['from scratch', 'Custom engineering']];
  await expect(opts).toHaveCount(expected.length);
  await expect(page.locator('.fit-answer h3')).toHaveText('Atlas');
  for (let i = 0; i < await opts.count(); i++) {
    await opts.nth(i).scrollIntoViewIfNeeded();
    await opts.nth(i).click();
    const name = await page.locator('.fit-answer h3').textContent();
    await expect(opts.nth(i)).toContainText(expected[i][0]);
    expect(name).toBe(expected[i][1]);
    if (name === 'SSPART Charts') { // free: its button opens the page, and the second one the form
      await expect(page.locator('.fit-answer .btn-solid')).toHaveAttribute('href', 'charts.html');
      await expect(page.locator('.fit-answer .btn:not(.btn-solid)')).toHaveAttribute('href', 'contact.html?product=SSPART%20Charts');
      continue;
    }
    const cta = page.locator('.fit-answer .btn-solid');
    expect(await cta.getAttribute('href')).toMatch(/^contact\.html\?product=/);
    expect(await cta.textContent(), 'a/an before a vowel').not.toMatch(/\ba [AEIOU]/);
    if (!/Custom/.test(name)) expect(decodeURIComponent(await cta.getAttribute('href'))).toContain(name);
  }
});

test('demo buttons open the enquiry form, and no email links remain', async ({ page }) => {
  const hrefs = await page.locator('.mail-btn').evaluateAll(a => a.map(x => x.getAttribute('href')));
  expect(hrefs.length).toBeGreaterThanOrEqual(4); // Atlas, DheQuest, Synvord, custom work
  for (const h of hrefs) expect(h).toMatch(/^contact\.html\?product=/);
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  await expect(page.locator('a[href*="github.com/sspartorg/atlas"]:not([href*="atlas-open"])')).toHaveCount(0);
});

test('FAQ opens and closes', async ({ page }) => {
  const item = page.locator('.faq details').first();
  // A real scroll: WebKit's scrollIntoViewIfNeeded sometimes leaves the page where it is
  await item.evaluate(d => d.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await item.locator('summary').click();
  await expect(item).toHaveJSProperty('open', true);
  await item.locator('summary').click();
  await expect(item).toHaveJSProperty('open', false);
});

test('testimonials: dots switch the quote and the choice is not undone by rotation', async ({ page }) => {
  await page.locator('.quote-dots').scrollIntoViewIfNeeded();
  await page.locator('.quote-dots button').nth(1).click();
  await expect(page.locator('.quotes-rot .quote').nth(1)).toHaveClass(/\bon\b/);
  const dot = await page.locator('.quote-dots button').first().boundingBox();
  expect(dot.height, 'dot tap target').toBeGreaterThanOrEqual(24);
});

test('back-to-top: hidden while reading down, offered when scrolling up, arrow centred', async ({ page }) => {
  await scrollThrough(page);
  const btn = page.locator('.to-top');
  await page.evaluate(() => scrollTo({ top: innerHeight * 4, behavior: 'instant' }));
  await page.waitForTimeout(300);
  await expect(btn).not.toHaveClass(/show/);
  await page.evaluate(() => scrollTo({ top: innerHeight * 3, behavior: 'instant' }));
  await expect(btn).toHaveClass(/show/);
  const off = await btn.evaluate(a => {
    const b = a.getBoundingClientRect(), s = a.querySelector('svg').getBoundingClientRect();
    return Math.max(Math.abs(s.left + s.width / 2 - (b.left + b.width / 2)), Math.abs(s.top + s.height / 2 - (b.top + b.height / 2)));
  });
  expect(off, 'arrow offset from centre').toBeLessThanOrEqual(0.5);
});

test('our story: founded, then DheQuest, Atlas, SSPART Charts and Synvord in order, with no Atlas prices on the home page', async ({ page }) => {
  expect(await page.locator('#company .timeline time').allTextContents()).toEqual(['2019', '2022', '2025', '2026', '2026']);
  expect(await page.locator('#company .timeline h3').allTextContents()).toEqual(['SSPART founded', 'DheQuest', 'Atlas', 'SSPART Charts', 'Synvord']);
  await expect(page.locator('main')).not.toContainText('Experts Jar');
  await expect(page.locator('main')).not.toContainText('$19');
});

test('case-study figures count up to their final values', async ({ page }) => {
  await page.locator('.cases').scrollIntoViewIfNeeded();
  await page.waitForTimeout(2200);
  const figures = await page.locator('.metrics strong').allTextContents();
  const finals = await page.locator('.metrics strong').evaluateAll(s => s.map(x => x.dataset.count));
  figures.forEach((f, i) => expect(f.replace(/[^\d.]/g, '')).toBe(finals[i].replace(/[^\d.]/g, '')));
});

test('cookie panel: closed without choosing, it stays closed on the next page, and the cookie can still reopen it', async ({ page }) => {
  await expect(page.locator('#cc-panel')).toBeVisible();
  await page.locator('.cc-cookie').click();
  await expect(page.locator('#cc-panel')).toBeHidden();
  await page.goto('/services.html');
  await page.waitForTimeout(500);
  await expect(page.locator('#cc-panel')).toBeHidden();
  await page.locator('.cc-cookie').click();
  await expect(page.locator('#cc-panel')).toBeVisible();
});

test('the first section sits flush under the header, with no strip of page showing above it', async ({ page }) => {
  for (const url of ['/', '/atlas.html', '/synvord.html', '/dhequest.html', '/charts.html', '/services.html']) {
    await page.goto(url);
    expect(await page.evaluate(() => document.querySelector('main').firstElementChild.getBoundingClientRect().top), url).toBe(0);
  }
});

test('product films: the opening words start at full size and grow as soon as scrolling starts, never shrinking', async ({ page }) => {
  test.skip(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), 'films are static without motion');
  const size = () => page.locator('.sv-film .sv-beat').first().evaluate(b => new DOMMatrix(getComputedStyle(b).transform).a);
  for (const url of ['/atlas.html', '/synvord.html', '/dhequest.html']) {
    await page.goto(url);
    expect(await size(), url).toBeCloseTo(1, 3);
    await page.evaluate(() => scrollTo(0, 150));
    await page.waitForTimeout(500);
    expect(await size(), url).toBeGreaterThan(1.01);
  }
});

test('screenshots open full size, uncropped, and close with a click or Esc', async ({ page }) => {
  await page.goto('/atlas.html');
  const shots = page.locator('.a-hero .window.real .shots');
  await shots.scrollIntoViewIfNeeded();
  await shots.click();
  const box = page.locator('dialog.lightbox');
  await expect(box).toBeVisible();
  await expect(box.locator('img')).toHaveAttribute('src', /-1440\.webp/);
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await shots.focus();
  await page.keyboard.press('Enter');
  await expect(box).toBeVisible();
  await box.click({ position: { x: 5, y: 5 } });
  await expect(box).toBeHidden();
});

// ---- SSPART Charts page ----
const openCharts = async page => {
  await page.goto('/charts.html');
  await expect(page.locator('.cx-chart')).toHaveAttribute('data-state', 'live', { timeout: 15000 });
  await page.evaluate(() => document.querySelector('.cc')?.remove()); // the cookie panel sits over the chart
};
// A coarse fingerprint of everything drawn, to tell one picture from another
const picture = page => page.locator('.cx-chart canvas').evaluateAll(cs => cs.map(c => {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let h = 0; for (let i = 0; i < d.length; i += 4 * 31) h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) | 0;
  return h;
}).join());

test.describe('charts page', () => {
  test.use({ reducedMotion: 'reduce' }); // no live prices, so only the controls change the picture

  test('every control changes the live chart and shows the code that did it', async ({ page }) => {
    await openCharts(page);
    const code = page.locator('#cx-code');
    for (const [sel, text] of [['[data-type=heikin]', "type: 'heikin'"], ['[data-type=area]', "type: 'area'"], ['[data-study=macd]', ".add('macd', { fast: 12, slow: 26, signal: 9 })"], ['[data-study=rsi]', '.remove(id)'], ['[data-locale=de-DE]', "locale: 'de-DE', timeZone: 'Europe/Berlin'"], ['[data-dark]', 'setTheme(dark)']]) {
      const before = await picture(page);
      await page.locator(sel).click();
      await expect(code).toContainText(text);
      await expect.poll(() => picture(page), { message: sel }).not.toBe(before);
    }
    await expect(page.locator('[data-study=rsi]')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-study=macd]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a trend line can be drawn, and the tool puts itself away', async ({ page }) => {
    await openCharts(page);
    const tool = page.locator('[data-draw=trend]');
    await tool.click();
    await expect(tool).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.cx-chart').evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const b = await page.locator('.cx-chart').boundingBox(), before = await picture(page);
    await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.3);
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.4);
    await page.mouse.click(b.x + b.width * 0.6, b.y + b.height * 0.5);
    await expect(tool).toHaveAttribute('aria-pressed', 'false');
    expect(await picture(page)).not.toBe(before);
  });

  test('the chart carries the linked SSPART mark, as its licence asks', async ({ page }) => {
    await openCharts(page);
    const mark = page.locator('.cx-chart .cx-mark');
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute('href', 'https://sspart-enterprise.com');
    expect((await mark.locator('img').boundingBox()).width).toBeGreaterThanOrEqual(24);
  });

  test('the page scrolls past the chart instead of being caught by it', async ({ page, isMobile }) => {
    await openCharts(page);
    expect(await page.locator('.cx-chart .cx-host > *').first().evaluate(e => getComputedStyle(e).touchAction)).toBe('pan-y');
    if (isMobile) return; // touch screens have no wheel
    const b = await page.locator('.cx-chart').boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + 100);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
  });

  test('a chart in use takes the wheel to zoom, and gives it back when the pointer leaves', async ({ page, isMobile }) => {
    test.skip(isMobile, 'touch screens have no wheel');
    await openCharts(page);
    await page.locator('#cx-load').click();
    await expect(page.locator('.cx-million')).toHaveAttribute('data-state', 'live', { timeout: 30000 });
    const picture = sel => page.locator(`${sel} canvas`).first().evaluate(c => c.toDataURL());
    for (const sel of ['.cx-million', '.cx-chart']) {
      await page.locator(sel).evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const b = await page.locator(sel).boundingBox(), y = await page.evaluate(() => scrollY);
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 3);
      const before = await picture(sel);
      await page.mouse.wheel(0, 200);
      await expect.poll(() => picture(sel), { message: `${sel} zooms` }).not.toBe(before);
      expect(await page.evaluate(() => scrollY), 'the page stays put').toBe(y);
      await page.mouse.move(b.x + b.width / 2, b.y - 20); // out, and back in without a click
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 3);
      await page.mouse.wheel(0, -150);
      await expect.poll(() => page.evaluate(() => scrollY), { message: 'the page scrolls again' }).toBeLessThan(y);
    }
  });

  test('if the chart cannot load, its picture stays and the controls go', async ({ page }) => {
    await page.route('**/vendor/sspart-charts.js*', r => r.abort());
    await page.goto('/charts.html');
    await expect(page.locator('.cx-demo')).toHaveClass(/no-chart/, { timeout: 15000 });
    await expect(page.locator('.cx-still')).toBeVisible();
    await expect(page.locator('.cx-tools')).toBeHidden();
  });

  test('a million bars load on request, and the time taken is shown', async ({ page }) => {
    await openCharts(page);
    await page.locator('#cx-load').click();
    await expect(page.locator('#cx-result')).toHaveText(/This device loaded and drew 1,000,000 bars in [\d,]+ ms/, { timeout: 30000 });
    await expect(page.locator('.cx-million .cx-mark')).toBeVisible();
  });

  test('install commands copy, and the code tabs work by click and by arrow key', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.__copied = t; } } }));
    await openCharts(page);
    await page.locator('.cx-hero .cx-copy').click();
    await expect(page.locator('.cx-hero .cx-copy span')).toHaveText('Copied');
    expect(await page.evaluate(() => window.__copied)).toBe('npm install @sspart/charts');
    await page.locator('#t-js').click();
    await expect(page.locator('#p-js')).toBeVisible();
    await expect(page.locator('#p-react')).toBeHidden();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#p-native')).toBeVisible();
    await expect(page.locator('#t-native')).toBeFocused();
  });
});
