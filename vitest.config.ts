import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { playwright } from '@vitest/browser-playwright';
import type { Page } from 'playwright';
import { defineConfig } from 'vitest/config';

type Media = Parameters<Page['emulateMedia']>[0];

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateMedia(media: Media): Promise<void>;
    /** The address of a stylesheet on another server. */
    serveCss(file: string, body: string): Promise<string>;
  }
}

/** Another server for the browser, because its port is another. It gives back the stylesheet that is in the address. */
const elsewhere = createServer(({ url }, response) => {
  response.setHeader('content-type', 'text/css').end(decodeURIComponent(url!.slice(url!.indexOf('?') + 1)));
});
let port: Promise<number> | undefined;
const listen = () =>
  new Promise<number>((done) => elsewhere.listen(0, '127.0.0.1', () => done((elsewhere.address() as AddressInfo).port)).unref());

export default defineConfig({
  test: {
    include: ['test/*.test.ts'], // the ones in test/playwright run in Playwright Test
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false, // the page is empty
      provider: playwright(),
      instances: [{ browser: 'chromium' }, { browser: 'webkit' }],
      commands: {
        emulateMedia: ({ page }, media: Media) => page.emulateMedia(media),
        serveCss: async (_, file: string, body: string) =>
          `http://127.0.0.1:${await (port ??= listen())}/${file}?${encodeURIComponent(body)}`,
      },
    },
  },
});
