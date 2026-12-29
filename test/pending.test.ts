import { expect, test } from 'vitest';
import { compute } from '../src/index.js';
import { addCss } from './add-css.js';
import './css/functions.css';

// In a file of their own, because WebKit applies no style tag that comes while an @import is loading,
// and each call brings cascadest's own functions with it.
const loading = '@import "https://elsewhere.example/slow.css";';
const saysSo = /there is no @function --slow, or .*, and whatever is in https:\/\/elsewhere.example\/slow.css$/;

test('the first call can come while an @import is loading', () => {
  addCss('@function --edge() { result: 1px solid black; }');
  addCss(loading);
  expect('--double(4px)').toComputeTo('calc(2px * 4)');
  expect('--brand()').toComputeTo('#639');
  expect(() => expect('--brand()').not.toComputeTo('#639')).toThrow('not to compute to #639');
  expect('--edge()').toComputeTo('1px solid currentcolor', { as: 'border' });
  expect(() => compute('--slow()')).toThrow(saysSo);
});

test('and so can a later one', async () => {
  compute('--brand()');
  await new Promise((done) => setTimeout(done, 50)); // or WebKit lists the tag, because another one has just left
  addCss(loading);
  expect(() => compute('--slow()')).toThrow(saysSo);
});
