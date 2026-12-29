import { afterEach, describe, expect, onTestFinished, test } from 'vitest';
import { commands } from 'vitest/browser';
import '../src/index.js';
import { addCss } from './add-css.js';
import './css/functions.css';

describe('toComputeTo', () => {
  test('evaluates both sides in the browser', () => {
    expect('--double(4px)').toComputeTo('8px');
    expect('--double(4px)').toComputeTo('calc(2px * 4)');
    expect('--half(10px)').toComputeTo('5px');
    expect('--double(4px)').not.toComputeTo('9px');
  });

  test('lengths in any unit', () => {
    expect('--double(0.5in)').toComputeTo('96px');
    expect('--double(1em)').toComputeTo('2em', { style: { 'font-size': '20px' } });
    expect('--half(200px / 3)').toComputeTo('calc(100px / 3)');
    expect('--half(50% + 10px)').toComputeTo('calc(5px + 50%)');
    expect('--half(100px)').not.toComputeTo('50%');
    expect('--half(100001px)').not.toComputeTo('50000px');
  });

  test('angles and numbers', () => {
    expect('--turn(0.25)').toComputeTo('0.25turn');
    expect('--columns()').toComputeTo('calc(2 / 2)');
    expect('--columns()').not.toComputeTo('1px');
  });

  test('0 is a number, not a length', () => {
    expect('--turn(0)').toComputeTo('0deg');
    expect('--space(0)').toComputeTo('0px');
    expect('--space(0)').not.toComputeTo('0');
  });

  test('an empty result', () => {
    expect('--nothing()').toComputeTo('');
    expect('--columns()').not.toComputeTo('');
  });

  test('colours in any notation', () => {
    expect('--brand()').toComputeTo('rebeccapurple');
    expect('--brand()').toComputeTo('#639');
    expect('--brand()').toComputeTo('hsl(270 50% 40%)');
    expect('--brand()').toComputeTo('oklch(44.027% 0.1603 303.373)');
    expect('--brand(0.5)').toComputeTo('rgb(102 51 153 / 50%)');
    expect('--lighter(red, 0%)').toComputeTo('red');
  });

  test('colours one step apart are different', () => {
    expect('--brand()').not.toComputeTo('rgb(103 51 153)');
    expect('--brand()').not.toComputeTo('rgb(102 51 153 / 99%)');
  });

  test('currentcolor is the colour of the calling element', () => {
    expect('--lighter(currentcolor, 0%)').toComputeTo('blue', { style: { color: 'blue' } });
  });

  test('values of several parts, through a property', () => {
    expect('--half(1in)').toComputeTo('48px 48px', { as: 'padding' });
    expect('--first-font(Inter)').toComputeTo('Inter,sans-serif', { as: 'font-family' });
  });
});

test('the default text colour has no sides, unlike light-dark()', () => {
  addCss('@function --edge() { result: 1px solid black; }');
  expect('--edge()').toComputeTo('1px solid', { as: 'border' });
  expect('--edge()').toComputeTo('1px solid currentcolor', { as: 'border' });
});

test('a text colour in a cascade layer counts on both sides, as with Tailwind', () => {
  addCss('@layer base { :root { color-scheme: light dark; color: light-dark(#222, #ddd); } }');
  expect('--ink()').toComputeTo('light-dark(#222, #ddd)', { as: 'color' });
  expect('--ink()').not.toComputeTo('light-dark(#222, #222)', { as: 'color' });
});

test('and also when it is the strongest rule of the page', () => {
  addCss('@layer a { :root { color-scheme: light dark; color: light-dark(#222, #ddd) !important; } }');
  expect('--ink()').toComputeTo('light-dark(#222, #ddd)', { as: 'color' });
});

test('what a test has rendered is left alone', async () => {
  addCss('button { color: light-dark(black, white); transition: all 50ms; }');
  const button = document.body.appendChild(document.createElement('button'));
  onTestFinished(() => button.remove());
  let transitions = 0;
  button.addEventListener('transitionrun', () => transitions++);
  const wait = () => new Promise((done) => setTimeout(done, 60));
  await wait();

  expect('--double(4px)').toComputeTo('8px');
  expect('--double(4px)').toComputeTo('calc(4px * 2)');
  expect('--brand()').toComputeTo('#639');
  expect('--brand()').toComputeTo('rgb(102 51 153)');
  expect('--half(10px)').toComputeTo('5px', { as: 'width' });
  await wait();
  expect(transitions).toBe(0);
});

test('works with .resolves', async () => {
  const done: Promise<void> = expect(Promise.resolve('--double(4px)')).resolves.toComputeTo('8px');
  await done;
});

test('its own functions survive a page that is emptied or has its styles off', () => {
  const styles = () => [...document.styleSheets, ...document.adoptedStyleSheets];
  expect('--double(1in)').toComputeTo('192px');
  styles().forEach((sheet) => (sheet.disabled = true));
  onTestFinished(() => styles().forEach((sheet) => (sheet.disabled = false)));
  addCss('@function --inch() { result: 1in; }');
  expect('--inch()').toComputeTo('96px');
  const own = new CSSStyleSheet();
  document.adoptedStyleSheets = [own];
  expect('--inch()').toComputeTo('96px');
  expect(document.adoptedStyleSheets.pop()).toBe(own); // as a test does to take its own away
});

describe('with other media', () => {
  afterEach(() => commands.emulateMedia({ media: null, forcedColors: null, colorScheme: null }));

  test('a function that asks for the theme is tested one theme at a time', async () => {
    addCss('@function --surface() { result: white; @media (prefers-color-scheme: dark) { result: black; } }');
    await commands.emulateMedia({ colorScheme: 'light' });
    expect('--surface()').toComputeTo('white');
    expect('--surface()').not.toComputeTo('light-dark(white, black)');
    await commands.emulateMedia({ colorScheme: 'dark' });
    expect('--surface()').toComputeTo('black');
    expect('--surface()').not.toComputeTo('light-dark(white, black)');
    addCss(':root { color-scheme: light dark; } @function --side() { result: light-dark(red, blue); }');
    expect('--side()').toComputeTo('blue');
    expect('--side()').toComputeTo('light-dark(red, blue)');
    expect('--side()').not.toComputeTo('light-dark(blue, blue)');
  });

  test('colours are not replaced where the page forces them', async () => {
    await commands.emulateMedia({ forcedColors: 'active' });
    expect('--brand()').not.toComputeTo('blue');
    expect('--brand()').toComputeTo('rebeccapurple');
  });

  test('a function only for print is there in print', async () => {
    await commands.emulateMedia({ media: 'print' });
    expect('--on-paper()').toComputeTo('serif');
  });
});

test('text is compared as CSS reads it', () => {
  expect('--first-font({"A 1" ,  B})').toComputeTo('"A 1",B,sans-serif');
  expect('--first-font("A 1")').not.toComputeTo('"A 1.0", sans-serif');
  expect('--first-font("A  1")').not.toComputeTo('"A 1", sans-serif');
  expect('--first-font(f(\n  a,\n  b\n))').toComputeTo('f(a, b), sans-serif');
});

test('the README says so', () => {
  addCss('@function --thin(--width) { result: var(--width) solid red; }');
  expect('--thin(0.5px)').toComputeTo('1px solid red', { as: 'border' });
  expect('--thin(1.8px)').toComputeTo('1px solid red', { as: 'border' });
  expect('--half(1px)').not.toComputeTo('1px');
  expect('--double(1em)').toComputeTo('2rem');
  expect('--double(1em)').not.toComputeTo('2rem', { style: { 'font-size': '20px' } });
});

test('a stylesheet from another server can be waited for', async () => {
  const late = await commands.serveCss('late.css', '@function --late() returns <length> { result: 7px; }');
  addCss(`@import "${late}";`);
  await expect.poll(() => '--late()').toComputeTo('7px');
});

describe('messages', () => {
  test('a failure names the call and both values', () => {
    expect(() => expect('--double(4px)').toComputeTo('9px')).toThrow(/^expected --double\(4px\) to compute to 9px, got 8px$/);
  });

  test('so does one with .not', () => {
    expect(() => expect('--double(4px)').not.toComputeTo('8px')).toThrow(/^expected --double\(4px\) not to compute to 8px, got 8px$/);
  });

  test('the diff has both values as the browser reads them', () => {
    const fail = () => expect('--double(4px)').toComputeTo('calc(3px * 3)', { as: 'width' });
    expect(fail).toThrow(expect.objectContaining({ actual: '8px', expected: '9px' }));
    expect(fail).toThrow('to compute to calc(3px * 3), got 8px');
  });

  test('no expected value at all, with .not too', () => {
    const tokens: Record<string, string> = {};
    expect(() => expect('--double(4px)').not.toComputeTo(tokens.gapp!)).toThrow(
      '--double(4px): the expected value has to be CSS text or a number, not undefined',
    );
  });

  test('a mistake is not a plain mismatch, so it fails with .not too', () => {
    expect(() => expect('--duble(4px)').not.toComputeTo('8px')).toThrow(/^--duble\(4px\): there is no @function --duble/);
    expect(() => expect('--double(4px)').not.toComputeTo('--duble(4px)')).toThrow('expected --duble(4px): there is no @function --duble');
  });

  test.each([8, 'double(4px)', '-double(4px)', 'my--double(4px)', '--gap,double(4px)', '--double (4px)', 'var(--gap)', '8px'])('something that is not a call: %s', (text) => {
    expect(() => expect(text).not.toComputeTo('9px')).toThrow(`A call is written as in CSS, such as '--double(4px)'; this is ${text}`);
  });

  test('an expected value that is not CSS', () => {
    expect(() => expect('--double(4px)').toComputeTo('4px; x')).toThrow(/^expected 4px; x: not valid CSS syntax$/);
    expect(() => expect('--double(4px)').toComputeTo('var(--none)')).toThrow(
      /^expected var\(--none\): it has no value: CSS found the call or its result invalid$/,
    );
  });
});
