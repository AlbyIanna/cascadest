import { toCompare, toRead, valueIn, verdict, type CallOptions } from './call.js';
import { answer } from './judge.js';

export type { CallOptions } from './call.js';

/** The value the browser computes for a call: `compute('--double(4px)')` is `'8px'`. Throws when it has none. */
export function compute(expression: string, options?: CallOptions): string {
  return valueIn(answer(toRead(expression, options)));
}

/** For any `expect` that runs in the page, next to the CSS: `expect.extend(matchers)`. */
export const matchers = {
  toComputeTo(this: { isNot?: boolean }, expression: string, expected: string | number, options?: CallOptions) {
    const question = toCompare(expression, expected, options);
    return verdict(question, answer(question), this.isNot);
  },
};
