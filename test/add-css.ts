import { onTestFinished } from 'vitest';

/** Adds a stylesheet to the page, until the end of the test. */
export function addCss(css: string) {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  onTestFinished(() => style.remove());
}
