# cascadest

**cascadest** is a library for testing CSS custom functions (`@function`), which [Chrome and Safari now support](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@function#browser_compatibility). It works with [Vitest](https://vitest.dev/), [Playwright Test](https://playwright.dev/) and [Storybook](https://storybook.js.org/). Each test runs a call in the browser and compares the result with the value you expect.

MIT licence

![A waterfall selected as in browser developer tools, with the test that checks it: expect('--double(4px)').toComputeTo('8px'), passing.](docs/opening.png)

```css
/* functions.css */
@function --double(--value <length>) returns <length> {
  result: calc(var(--value) * 2);
}
```

```ts
import { expect, test } from 'vitest';
import 'cascadest';
import './functions.css';

test('doubles a length', () => {
  expect('--double(4px)').toComputeTo('8px');
});
```

This is what Vitest prints for that test and two wrong ones:

```text
$ npx vitest run --reporter=verbose

 ✓ |chromium| functions.test.ts > doubles a length 3ms
 × |chromium| functions.test.ts > a wrong value 78ms
   → expected --double(4px) to compute to 9px, got 8px
 × |chromium| functions.test.ts > a misspelled name 6ms
   → --duble(4px): there is no @function --duble. The stylesheet defines: --double

      Tests  2 failed | 1 passed (3)
```

## Why

Browsers don’t report an error when a call to a CSS function is wrong. Let’s say you have a function named `--double`. If you mistype it and write `margin-left: --duble(4px)`, the margin is `0px`, as if you had never set it. With **cascadest** the test fails, and the message tells you that `--duble` doesn’t exist.

## Quick start

With [Vitest browser mode](https://vitest.dev/guide/browser/):

```bash
npm install -D cascadest vitest @vitest/browser-playwright playwright
npx playwright install chromium
```

```ts
// vitest.config.ts
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
    },
  },
});
```

Write the test above and run `npx vitest`. If other tests of yours run in Node, keep them apart with [`test.projects`](https://vitest.dev/guide/projects).

With TypeScript 6 or later, add `"types": ["vite/client"]` to the `compilerOptions` in your `tsconfig.json`. Without it, TypeScript reports an error on the import of the CSS file.

## Examples

```ts
// compare a call with a value
expect('--double(4px)').toComputeTo('8px');

// check the value a property makes of it
expect('--double(4px)').toComputeTo('8px', { as: 'width' });

// set a font size, or a variable, for the call
expect('--double(1em)').toComputeTo('40px', {
  style: { 'font-size': '20px' },
});

// put an argument that has commas in braces, as in CSS
expect('--stack({Inter, Arial})').toComputeTo('Inter, Arial');

// get the value as text: import { compute } from 'cascadest'
compute('--double(4px)'); // '8px'
```

## In Playwright Test

Import `test` and `expect` from cascadest. Every check needs its `await`.

```ts
import { expect, test } from 'cascadest/playwright';

test('doubles a length', async ({ loadCss }) => {
  await loadCss('./functions.css');
  await expect('--double(4px)').toComputeTo('8px');
});
```

To test on a page of your app, open it with `page.goto()` instead of `loadCss()`.

## In Storybook

Give the matcher to Storybook’s own `expect`, then use it in a `play` function.

```ts
// .storybook/preview.ts
import { matchers } from 'cascadest/matchers';
import { expect } from 'storybook/test';
import '../functions.css';

expect.extend(matchers);
```

```ts
export const Doubles = {
  play: async () => {
    await expect('--double(4px)').toComputeTo('8px');
  },
};
```

## Comparing values

The browser evaluates both sides, so the expected value can be any CSS: `calc(100px / 3)`, `2em`, another function.

Take these functions:

```css
@function --inch() returns <length> { result: 1in; }
@function --quarter() returns <angle> { result: 0.25turn; }
@function --brand() returns <color> { result: rebeccapurple; }
@function --zero() { result: 0; }
@function --line() { result: 1px solid red; }
```

All these checks pass:

```ts
test('equal', () => {
  expect('--inch()').toComputeTo('96px');
  expect('--quarter()').toComputeTo('90deg');
  expect('--brand()').toComputeTo('#639');
});

test('not equal', () => {
  // a number is not a length
  expect('--zero()').not.toComputeTo('0px');

  // a value with several parts is compared as text...
  expect('--line()').not.toComputeTo('1px solid #f00');
  // ...unless you name the property
  expect('--line()').toComputeTo('1px solid #f00', { as: 'border' });
});
```

## Good to know

- Without `returns`, a function gives the text left after substitution: `calc(10px / 2)`, not `5px`. That is how CSS works. `toComputeTo('5px')` still passes.
- Values are read before layout, so `50%` stays `50%`. What only layout decides, such as the columns of an `auto-fill` grid, can’t be tested here.
- In Vitest, all the tests in a file run in the same page. If a test adds a style, such as a new value for a CSS variable, remove it at the end of that test. Otherwise it is still there for the tests that follow.
- In Chromium a function has no value when its argument calls the same function, as in `--double(--double(1px))`. This is an [open Chromium issue](https://issues.chromium.org/issues/514021797), not a limit of cascadest.

## Browsers

`@function` works in Chrome since version 139 and in [Safari since 27.3](https://webkit.org/blog/18661/webkit-features-for-safari-27-3/). Firefox doesn’t have it yet. cascadest is tested in Chromium and in the WebKit that comes with Playwright, not in Safari itself.

To run your Vitest tests in WebKit too, install it with `npx playwright install webkit` and add `{ browser: 'webkit' }` to `instances` in `vitest.config.ts`.

## Related work

[css-expect](https://github.com/schalkneethling/css-expect) by Schalk Neethling came first with the idea of asking the browser. It runs in Node and opens a browser of its own. **cascadest** is a matcher for the test tool you have, and compares values rather than text.

## Licence

MIT
