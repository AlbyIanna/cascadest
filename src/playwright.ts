import { expect as baseExpect, test as baseTest, type Frame, type Page } from '@playwright/test';
import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { toCompare, toRead, valueIn, verdict, type CallOptions } from './call.js';
import { answer, type Question } from './judge.js';

export type { CallOptions } from './call.js';

/** `expect` and `compute` for a page or a frame of yours: a second page, or one that a whole file shares. */
export function onPage(target: Page | Frame | (() => Page | Frame)) {
  const ask = (question: Question) => {
    const page = typeof target === 'function' ? target() : target;
    // A locator has an evaluate() too, with other arguments.
    if (!('goto' in page)) throw new TypeError('onPage() takes a page or a frame');
    return page.evaluate(answer, question);
  };
  return {
    /** The value the browser computes for a call: `await compute('--double(4px)')` is `'8px'`. Throws when it has none. */
    async compute(expression: string, options?: CallOptions): Promise<string> {
      return valueIn(await ask(toRead(expression, options)));
    },
    // The first extend() makes a copy: Playwright adds the matcher to the `expect` it is called on as well.
    expect: baseExpect.extend({}).extend({
      /**
       * The CSS expression gives a value equivalent to this one:
       * `await expect('--double(4px)').toComputeTo('8px')`.
       */
      async toComputeTo(expression: string, expected: string | number, options?: CallOptions) {
        const question = toCompare(expression, expected, options);
        return verdict(question, await ask(question), this.isNot);
      },
    }),
  };
}

/** The page of the test that is running: a Playwright worker runs one at a time. */
let current: Page | undefined;

export const { compute, expect } = onPage(() => {
  if (!current) {
    throw new Error(
      "cascadest asks the test's page: take `page` or `loadCss` in the test, with `test` from 'cascadest/playwright'. " +
        'If a fixture of yours replaces `page`, use onPage(page)',
    );
  }
  return current;
});

export const test = baseTest.extend<{
  /** Opens a page that has only these stylesheets. Relative paths start at the test file. */
  loadCss: (...files: string[]) => Promise<void>;
}>({
  page: async ({ page }, use) => {
    current = page;
    await use(page);
    current = undefined;
  },
  loadCss: async ({ page }, use, { file }) => {
    const outer = current;
    current = page; // another one, when a fixture of the user's replaces it
    await use((...files) => load(page, files.map((name) => resolve(dirname(file), name))));
    current = outer;
  },
});

const ORIGIN = 'http://cascadest.localhost';

/** Served from disk under one origin: from file: addresses the browser would not list a stylesheet's functions. */
async function load(page: Page, files: string[]) {
  const onDisk = (url: string) => {
    if (!url.startsWith(ORIGIN)) return url;
    try {
      return fileURLToPath(`file://${new URL(url).pathname}`);
    } catch {
      return url; // such as url(50%.png)
    }
  };
  const links = files.map((file) => `<link rel="stylesheet" href="${pathToFileURL(file).pathname.replaceAll('&', '&amp;')}">`);
  const body = `<!doctype html><meta name="viewport" content="width=device-width">${links.join('')}<body style="margin: 0">`;
  await page.route(`${ORIGIN}/**`, (route) => {
    const url = route.request().url();
    if (url === `${ORIGIN}/`) return route.fulfill({ contentType: 'text/html; charset=utf-8', body });
    if (!statSync(onDisk(url), { throwIfNoEntry: false })?.isFile()) return route.fulfill({ status: 404 });
    const isCss = route.request().resourceType() === 'stylesheet';
    return route.fulfill({ path: onDisk(url), ...(isCss && { contentType: 'text/css; charset=utf-8' }) }); // whatever its extension
  });
  await page.goto('about:blank'); // or a stylesheet that the page was still loading would count as missing
  const missing = new Set<string>();
  page.on('response', (response) => {
    if (response.status() >= 400 && response.request().resourceType() === 'stylesheet') missing.add(onDisk(response.url()));
  });
  page.on('requestfailed', (request) => {
    if (request.resourceType() === 'stylesheet') missing.add(onDisk(request.url()));
  });
  await page.goto(ORIGIN);
  if (missing.size > 0) throw new Error(`Could not load ${[...missing].join(', ')}`);
}
