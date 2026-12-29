import { writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect as playwrightExpect, type Page } from '@playwright/test';
import { compute, expect, onPage, test } from '../../src/playwright.js';

const failure = (check: Promise<unknown>) => check.then(() => 'it passed', (error: Error) => error.message);

test.describe('with stylesheets from disk', () => {
  test.beforeEach(({ loadCss }) => loadCss('../css/functions.css'));

  test('right values pass, wrong ones say what the browser gives', async () => {
    await expect('--double(4px)').toComputeTo('8px');
    await expect('--double(48px)').toComputeTo('1in');
    await expect('--double(4px)').not.toComputeTo('9px');
    await expect('--double(1em)').toComputeTo('40px', { as: 'width', style: { 'font-size': '20px' } });
    expect(await compute('--double(4px)')).toBe('8px');

    expect(await failure(expect('--double(4px)').toComputeTo('9px'))).toContain('expected --double(4px) to compute to 9px, got 8px');
    expect(await failure(expect('--double(48px)').not.toComputeTo('1in'))).toContain('expected --double(48px) not to compute to 1in, got 96px');
  });

  test('a call without a value fails, also with not', async () => {
    expect(await failure(expect('--duble(4px)').not.toComputeTo('8px'))).toContain('there is no @function --duble. The stylesheet defines: --double');
    expect(await failure(expect('--double(red)').not.toComputeTo('8px'))).toContain('Declared as --double(');
    expect(await failure(expect('--double(4px)').not.toComputeTo(undefined as never))).toContain('not undefined');
    expect(await failure(compute('--double(red)'))).toContain('it has no value');
  });

  test('soft, poll and the matchers of Playwright are still there', async ({ page }) => {
    await expect.soft('--double(4px)').toComputeTo('8px');
    await expect(page.locator('body')).toHaveCount(1);
    await page.evaluate(() => {
      setTimeout(() => document.head.insertAdjacentHTML('beforeend', '<style>@function --late() { result: 1px; }</style>'), 200);
    });
    await expect.poll(() => '--late()').toComputeTo('1px');
  });
});

test('a missing stylesheet, or a missing import, is an error', async ({ loadCss }) => {
  expect(await failure(loadCss('../css/nowhere.css'))).toMatch(/Could not load .*css.nowhere\.css/);
  expect(await failure(loadCss('./broken.css'))).toMatch(/Could not load .*playwright.gone\.css/);
  expect(await failure(loadCss('../css'))).toMatch(/Could not load .*test.css$/); // a folder
});

test('a url() that is not a valid address does not stop the test', async ({ loadCss }) => {
  await loadCss('./percent.css');
  await expect('--one()').toComputeTo('1px');
});

test('an @import can come from a server on this machine, and through a redirect', async ({ loadCss, context, browserName }, testInfo) => {
  if (browserName === 'chromium') await context.grantPermissions(['local-network-access']);
  const server = createServer(({ url }, response) => {
    if (url === '/tokens') response.writeHead(302, { location: '/tokens@1.2.3.css' }).end();
    else response.writeHead(200, { 'content-type': 'text/css' }).end('@function --remote() { result: 7px; }');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const css = testInfo.outputPath('redirect.css');
  await writeFile(css, `@import "http://127.0.0.1:${(server.address() as AddressInfo).port}/tokens";`);
  await loadCss(css);
  await expect('--remote()').toComputeTo('7px');
  server.close();
});

test('what the page before was still loading does not count as missing', async ({ page, loadCss }) => {
  await page.route('http://app.test/**', (route) =>
    route.request().url().endsWith('.css') ? undefined : route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  );
  await page.goto('http://app.test/');
  const asked = page.waitForRequest('**/late.css');
  await page.evaluate(() => {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/late.css' }));
  });
  await asked;
  await loadCss('../css/functions.css');
  await expect('--double(4px)').toComputeTo('8px');
});

const replaced = test.extend({
  page: async ({ page, context }, use) => {
    await page.setContent('<style>@function --double(--v) { result: 0px; }</style>');
    await use(await context.newPage());
  },
});
replaced('loadCss goes with the page that the test has', async ({ loadCss }) => {
  await loadCss('../css/functions.css');
  await expect('--double(4px)').toComputeTo('8px');
});

test("Playwright's own expect has no such matcher, or it would ask the page of another test", () => {
  expect('toComputeTo' in playwrightExpect('--double(4px)')).toBe(false);
});

test('without a page the error says what to take', async () => {
  expect(await failure(expect('--double(4px)').toComputeTo('8px'))).toContain('take `page` or `loadCss` in the test');
});

test('a frame, or a second page, answers for itself', async ({ page, context }) => {
  const who = (name: string) => `<style>@function --who() { result: ${name}; }</style>`;
  await page.setContent(`${who('outer')}<iframe srcdoc="${who('inner')}"></iframe>`);
  const second = await context.newPage();
  await second.setContent(who('second'));
  await expect('--who()').toComputeTo('outer');
  await onPage(page.frames()[1]!).expect('--who()').toComputeTo('inner');
  expect(await onPage(() => second).compute('--who()')).toBe('second');
  expect(await failure(onPage(page.locator('iframe') as never).compute('--who()'))).toContain('onPage() takes a page or a frame');
});

test.describe('on an app that restricts styles and scripts', () => {
  const css = `
    @function --double(--v <length>) returns <length> { result: calc(var(--v) * 2); }
    @property --c { syntax: "<color>"; inherits: true; initial-value: red; }
    :root { color-scheme: light dark; --c: light-dark(white, red); }
    @function --surface() returns <color> { result: var(--c); }`;
  const open = async (page: Page, policy: string) => {
    await page.route('http://app.test/**', (route) =>
      route.request().url().endsWith('.css')
        ? route.fulfill({ contentType: 'text/css', body: css })
        : route.fulfill({
            contentType: 'text/html',
            headers: { 'content-security-policy': policy },
            body: '<!doctype html><link rel="stylesheet" href="/app.css"><body>',
          }),
    );
    await page.goto('http://app.test/');
  };

  for (const policy of ["style-src 'self'", "default-src 'self'; require-trusted-types-for 'script'"]) {
    test(policy, async ({ page }) => {
      await open(page, policy);
      await expect('--double(48px)').toComputeTo('1in');
      expect(await failure(expect('--double(48px)').not.toComputeTo('1in'))).toContain('got 96px');
      // Telling the two sides apart needs a <style>.
      expect(await failure(expect('--surface()').not.toComputeTo('light-dark(white, red)'))).toContain('Content-Security-Policy refuses it');
    });
  }

  test('style-src-attr', async ({ page }) => {
    await open(page, "style-src 'self' 'unsafe-inline'; style-src-attr 'none'");
    await page.evaluate(() => document.documentElement.style.setProperty('--gap', '4px'));
    await expect('--surface()').toComputeTo('light-dark(white, red)');
    await expect('--surface()').not.toComputeTo('light-dark(white, white)');
    expect(await page.evaluate(() => document.documentElement.style.cssText)).toBe('--gap: 4px;');
  });

  test('without its policy, when Playwright bypasses it', async ({ browser }) => {
    const page = await browser.newPage({ bypassCSP: true });
    await open(page, "style-src 'self'");
    await onPage(page).expect('--surface()').toComputeTo('light-dark(white, red)');
    await onPage(page).expect('--surface()').not.toComputeTo('light-dark(white, white)');
    await page.close();
  });

  test('and changes its first adopted stylesheet later', async ({ page }) => {
    await open(page, "style-src 'self'");
    const adopt = (color: string) =>
      page.evaluate((css) => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        document.adoptedStyleSheets[0] = sheet;
      }, `@function --theme() { result: ${color}; }`);
    await adopt('white');
    await expect('--theme()').toComputeTo('white');
    await adopt('black');
    await expect('--theme()').toComputeTo('black');
  });
});
