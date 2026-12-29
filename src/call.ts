import type { Answer, Question } from './judge.js';

export interface CallOptions {
  /**
   * Read the computed value of a CSS property set to the call: `{ as: 'width' }`.
   * Without it you get the function's own result.
   */
  as?: string;
  /** Declarations on the element that makes the call: `{ '--gap': '4px', 'font-size': '20px' }`. */
  style?: Record<string, string>;
}

export function toRead(expression: string, options: CallOptions = {}): Question {
  // Without the two dashes, or with a space before the parenthesis, CSS sees no call and gives the text back.
  if (typeof expression !== 'string' || !/(?<![\w-])--[^\s(),]+\(/.test(expression)) {
    throw new TypeError(`A call is written as in CSS, such as '--double(4px)'; this is ${expression}`);
  }
  return { ...options, expression };
}

export function toCompare(expression: string, expected: string | number, options?: CallOptions): Question {
  if (typeof expected !== 'string' && !Number.isFinite(expected)) {
    throw new TypeError(`${expression}: the expected value has to be CSS text or a number, not ${expected}`);
  }
  return { ...toRead(expression, options), expected: String(expected) };
}

export function valueIn(answer: Answer): string {
  if ('problem' in answer) throw new Error(answer.problem);
  return answer.actual;
}

/** What a matcher returns to `expect`. */
export function verdict({ expression, expected }: Question, answer: Answer, isNot?: boolean) {
  if ('problem' in answer) throw new Error(answer.problem);
  const { actual, equivalent, scheme } = answer;
  return {
    pass: equivalent === true,
    actual,
    expected: answer.expected,
    message: () =>
      `expected ${expression} ${isNot ? 'not ' : ''}to compute to ${expected}, got ${actual}` +
      (scheme ? ` with color-scheme: ${scheme}` : ''),
  };
}
