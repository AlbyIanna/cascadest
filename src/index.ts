import { expect } from 'vitest';
import { matchers, type CallOptions } from './matchers.js';

export { compute, type CallOptions } from './matchers.js';

declare module 'vitest' {
  interface Matchers<R, T> {
    /**
     * The CSS expression gives a value equivalent to this one:
     * `expect('--double(4px)').toComputeTo('8px')`.
     *
     * The browser evaluates both in the same place, so `1in` equals `96px` and
     * `red` equals `hsl(0 100% 50%)`.
     */
    toComputeTo(expected: string | number, options?: CallOptions): R;
  }
}

expect.extend(matchers);
