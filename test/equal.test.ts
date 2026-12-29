import { beforeEach, describe, expect, onTestFinished, test } from 'vitest';
import { server } from 'vitest/browser';
import { compute } from '../src/index.js';
import { addCss } from './add-css.js';
import './css/same.css';

// same.css gives :root a transition: the one that starts when the stylesheet arrives, or after a test, ends here.
beforeEach(() => document.getAnimations().forEach((animation) => animation.finish()));

type Pair = [value: string, expected: string];

const EQUAL: Record<string, Pair[]> = {
  '': [
    // To the last of the six digits Chromium prints.
    ['calc(16px * pow(1.25, 7))', '76.294px'],
    ['calc(0.1 + 0.2 - 0.3)', '0'],
    ['200ms', '0.2s'],
    ['2dppx', '192dpi'],
    ['16 / 9', '16/9'],
    ['Inter /* a comment */, Arial', 'Inter, Arial'],
    ['rgb(none 0 0)', 'black'],
    ['color(srgb calc(infinity) 0 0)', 'color(srgb calc(infinity) 0 0)'],
    ['0 0 4px rgb(0 0 0 / 50%)', '0 0 4px rgba(0, 0, 0, 0.5)'],
    ['0 0 4px rgb(255 0 0)', '0 0 4px HSL(0 100% 50%)'],
    ['LIGHT-DARK(white, black)', 'LIGHT-DARK(#fff, #000)'],
    ['light-dark(white, black)', 'light-dark(#fff, #000)'],
    ['0 0 4px light-dark(white, black)', '0 0 4px light-dark(#fff, #000)'],
    ['light-dark(url("a.svg"),url("b.svg"))', 'light-dark(url("a.svg"), url("b.svg"))'],
    ['0 0 4px rgb(0 0 0 / calc(2 * (5% + 5%)))', '0 0 4px rgb(0 0 0 / 20%)'],
    ['0 0 4px color-mix(in srgb, black 50%, transparent)', '0 0 4px rgb(0 0 0 / 50%)'],
    ['0 0 4px rgb(0 0 0 / calc(1 - min(1, (1 / (1 + (1))))))', '0 0 4px rgb(0 0 0 / 50%)'],
    ['linear-gradient(to bottom, red, blue)', 'linear-gradient(180deg, red, blue)'],
    // Colours in every notation, inside a longer value.
    ['0 0 4px lab(50% 40 59.5)', '0 0 4px lab(50 40 59.5)'],
    ['0 0 4px oklab(0.4 0.1 0.1)', '0 0 4px oklab(40% 0.1 0.1)'],
    ['0 0 4px lch(50% 40 60)', '0 0 4px lch(50 40 60deg)'],
    ['0 0 4px oklch(0.4 0.1 60)', '0 0 4px oklch(40% 0.1 60deg)'],
    ['0 0 4px hwb(0 0% 0%)', '0 0 4px rgb(255 0 0)'],
    ['0 0 4px hsla(0, 100%, 50%, 0.5)', '0 0 4px rgba(255, 0, 0, 0.5)'],
    ['0 0 4px color(srgb 1 0 0)', '0 0 4px rgb(255 0 0)'],
    // White space and comments.
    ['1px\n    solid\n    red', '1px solid red'],
    ['1px/**/solid', '1px solid'],
    ['a/* 1 *//* 2 */b', 'a b'],
    ['a /* * / */ b', 'a b'],
    ['a / b /* x */ c', 'a / b c'],
    ['f(a /* x */)', 'f(a)'],
    ['[ full-start ] 1fr', '[full-start] 1fr'],
    ['minmax( 0 , 1fr )', 'minmax(0,1fr)'],
    ['url( "a.svg" )', 'url("a.svg")'],
    ['url("a.svg" /* x */)', 'url("a.svg")'],
    ['url(a.svg) /* x */ f(a)', 'url(a.svg) f(a)'],
    ['url(gradient.svg) rgb(255 0 0)', 'url(gradient.svg) oklch(0.627955 0.257683 29.2339)'],
    // Numbers.
    ['0', 'calc(0.1 + 0.2 - 0.3)'],
    ['calc(1e-7 * 1)', '0.0000001'],
    ['123456.4', '123456.1'],
    ['9999999', '+9999999'],
    ['33.3333px', 'calc(100px / 3)'],
    ['9.99995px', '10px'],
    ['calc(50% + 100px / 3)', 'calc(50% + 33.3333px)'],
    ['calc(50% + 100px / 3)', 'calc(50% + 33.3334px)'],
    ['calc(0.3 - 0.1 - 0.2)', '0'], // it is -5.55112e-17
    ['0.0000009', '0'],
    // The direction of a gradient.
    ['linear-gradient(to RIGHT, red, blue)', 'linear-gradient(90DEG, red, blue)'],
    ['linear-gradient(to right, red, blue), linear-gradient(to left, red, blue)', 'linear-gradient(90deg, red, blue), linear-gradient(270deg, red, blue)'],
    ['linear-gradient(+90deg, red, blue)', 'linear-gradient(to right, red, blue)'],
    ['linear-gradient(.5deg, red, blue)', 'linear-gradient(0.5deg, red, blue)'],
    ['linear-gradient(to top, red, blue)', 'linear-gradient(0deg, red, blue)'],
    ['linear-gradient(to left, red, blue)', 'linear-gradient(270deg, red, blue)'],
    ['linear-gradient(hsl(0 100% 50%), rgb(0 0 255))', 'linear-gradient(rgb(255 0 0), hwb(240 0% 0%))'],
  ],
  transform: [
    ['translateX(1in)', 'translateX(96px)'],
    ['translate(10px)', 'translateX(10px)'],
    ['rotate(0.25turn)', 'rotate(90deg)'],
    ['scale(200%)', 'scale(2)'],
    ['none', 'none'],
    // Beside every other function, too.
    ...['perspective(9px)', 'matrix(1, 2, 3, 4, 5, 6)', 'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)', 'scale3d(1, 2, 3)', 'rotateX(9deg)', 'skewY(9deg)'].map(
      (x): Pair => [`${x} translateX(9px)`, `${x} translate(9px)`],
    ),
    ['translate(-50%, calc(-100% - 12px)) scale(.9)', 'translate(-50%, calc(-12px - 100%)) scale(0.9)'],
    ['translate(round(-50%, 1px), abs(5% - 1in))', 'translate(round(-50%, 1px), abs(5% - 96px))'],
  ],
  '-webkit-transform': [['translateX(round(50%, 1in))', 'translateX(round(50%, 96px))']],
  filter: [['drop-shadow(0 0 4px oklch(0.627955 0.257683 29.2339))', 'drop-shadow(0 0 4px red)']],
  'line-height': [
    ['calc(3 / 2)', '1.5'],
    ['1.5em', '24px'],
    ['normal', 'normal'],
  ],
  font: [['1rem/calc(3 / 2) Arial', '16px/1.5 Arial']],
  'box-shadow': [
    ['0 0 4px color-mix(in srgb, black 50%, transparent)', '0 0 4px rgb(0 0 0 / 50%)'],
    ['0 0 4px rgb(from red r g b / 50%), 0 1px blue', '0 0 4px #ff000080, 0 1px #00f'],
    ['0 0 4px light-dark(white, black)', '0 0 4px light-dark(#fff, #000)'],
    ['0 0 4px light-dark(white, red)', '0 0 4px --other-theme()'],
  ],
  border: [['1px solid red', '1px solid #f00']],
  'background-image': [
    ['linear-gradient(hsl(0 100% 50%), white)', 'linear-gradient(red, white)'],
    ['linear-gradient(red, blue)', 'linear-gradient(to bottom, red, blue)'],
    ['linear-gradient(in oklch, oklch(60% 50% 30deg), white)', 'linear-gradient(in oklch, oklch(0.6 0.2 30), #fff)'],
    ['linear-gradient(90deg in oklab, gold, blue)', 'linear-gradient(to right in oklab, gold, blue)'],
    ['linear-gradient(-90deg, red, blue)', 'linear-gradient(to left, red, blue)'],
    ['linear-gradient(-180deg in oklab, red, blue)', 'linear-gradient(to bottom in oklab, red, blue)'],
    ['linear-gradient(-255.9deg, red, blue)', 'linear-gradient(104.1deg, red, blue)'],
    ['linear-gradient(-400deg, red, blue)', 'linear-gradient(-40deg, red, blue)'],
    ['repeating-linear-gradient(1turn, red, blue 9px)', 'repeating-linear-gradient(to top, red, blue 9px)'],
  ],
  'aspect-ratio': [
    ['calc(1600 / 1200)', '4 / 3'],
    ['1600 / 1200', '4 / 3'],
    ['auto 1.5', 'auto 3 / 2'],
    ['auto 1.5', 'auto calc(3 / 2)'],
    ['calc(1 / 1080)', '1 / 1080'],
    ['calc(1 / 1083)', '1 / 1083'],
    ['auto', 'auto'],
  ],
  'padding-inline': [['max(1rem, (100% - 320px) / 2)', 'max(16px, 50% - 160px)']],
};

const DIFFERENT: Record<string, Pair[]> = {
  '': [
    ['rgb(102 51 153)', 'rgb(102 52 153)'],
    ['rgb(102 51 153)', 'rgb(102 51 154)'],
    ['rgb(102 51 153)', 'rgb(102 51 153 / 0)'],
    ['rgb(102 51 153)', 'color(srgb 0.40314 0.2 0.6)'],
    ['color(display-p3 1 0 0)', 'red'],
    ['transparent', 'none'],
    ['light-dark(white, black)', 'light-dark(white, red)'],
    ['light-dark(white, black)', 'light-dark(red, black)'],
    ['light-dark(white, black)', '--other-theme()'],
    ['1.5', '1.501'],
    ['calc(50% + 10px)', 'calc(50% + 99px)'],
    ['100001', '100000'],
    ['Open Sans', 'OpenSans'],
    ['Inter, Arial, serif', 'Inter, Arial'],
    ['Header', 'header'],
    ['1px solid red', '1px solid #f00'],
    ['0 0 4px rgb(0 0 0 / 50%)', '0 0 4px rgb(0 0 0 / 51%)'],
    ['0 0 4px rgb(0 0 0 / 50%)', '0 0 5px rgb(0 0 0 / 50%)'],
    ['"rgb(0 0 0)"', '"rgb(0, 0, 0)"'],
    ['url(/a/*x*/b.svg)', 'url(/a/*y*/b.svg)'],
    ['light-dark(url("a.svg"), url("b.svg"))', 'light-dark(url("a.svg"), url("c.svg"))'],
    ['linear-gradient(in oklch, oklch(1 0 0), blue)', 'linear-gradient(in oklch, rgb(255 255 255), blue)'],
    ['LINEAR-GRADIENT(in oklch, oklch(1 0 0), blue)', 'LINEAR-GRADIENT(in oklch, rgb(255 255 255), blue)'],
    ['LIGHT-DARK(white, black)', 'LIGHT-DARK(white, red)'],
    ['33.3333px', '33.3335px'],
    ['"linear-gradient(to right, red, blue)"', '"linear-gradient(90deg, red, blue)"'],
    ['linear-gradient(to RIGHT, red, blue)', 'linear-gradient(to LEFT, red, blue)'],
    ['linear-gradient(1turn, red, blue)', 'linear-gradient(1deg, red, blue)'],
    // Colours inside a longer value.
    ['0 0 4px lab(50% 40 59.5)', '0 0 4px lab(50% 40 40)'],
    ['0 0 4px my-rgb(0 0 0)', '0 0 4px my-rgb(0 0 0 / 1)'],
    ['0 0 4px myrgb(0 0 0)', '0 0 4px myrgb(0 0 0 / 1)'],
    ['0 0 4px rgb(0 0 0)', 'rgb(0 0 0) 0 0 4px'],
    ['0 0 4px rgb(1 1 1), 0 0 4px rgb(9 9 9)', '0 0 4px rgb(9 9 9), 0 0 4px rgb(1 1 1)'],
    ['rgb(102 51 153 / 0.5)', 'rgb(102 51 153 / 0.5025)'],
    // Strings and addresses are kept as they are.
    ['"a\\"  b"', '"a\\" b"'],
    ["'a  b'", "'a b'"],
    ["'a\\'  b'", "'a\\' b'"],
    ['"" "a  b"', '"" "a b"'],
    ["'' 'a  b'", "'' 'a b'"],
    ["'/*x*/'", "'/*y*/'"],
    ['"/*x*/"', '"/*y*/"'],
    ['URL(/a/*x*/b.svg)', 'URL(/a/*y*/b.svg)'],
    ['url(/a/*x*/b.svg),"c"', 'url(/a/*y*/b.svg),"c"'],
    ['url(a\\)/*x*/b.svg)', 'url(a\\)/*y*/b.svg)'],
    ["url('a)/*x*/b.svg')", "url('a)/*y*/b.svg')"],
    ['url( "a)/*x*/b.svg" )', 'url( "a)/*y*/b.svg" )'],
    ["'rgb(0 0 0)'", "'rgb(0, 0, 0)'"],
    ['1px /* x */ solid /* y */ red', '1px /* x */ dashed /* y */ red'],
    ['a / b', 'a / c /* x */'],
    // Numbers and their kinds.
    ['0', '0px'],
    ['0', '0deg'],
    ['0.0000015', '0'],
    ['0.00001', '0.00002'],
    ['1e10', '1e11'],
    ['1e-3', '2e-3'],
    ['-5px', '5px'],
    ['calc(-1 * (50% + 3px))', 'calc(50% + 3px)'],
    ['calc(50% + 100px / 3)', 'calc(50% + 33.34px)'],
    ['123456', '123457'],
    ['123456px', '123457px'],
    ['9999999', '10000000'],
    ['-2147483646', '-2147483647'],
    ['12345.6', '12345.9'],
    ['0.1s', '0.2s'],
    ['1dppx', '2dppx'],
    ['90deg', '91deg'],
    ['10px', '10deg'],
    ['1s', '1'],
    ['1s', '1px'],
    ['1px', 'auto'],
    ['auto', '1px'],
    // The direction of a gradient.
    ['linear-gradient(to right bottom, red, blue)', 'linear-gradient(to right, red, blue)'],
    ['linear-gradient(to right top, red, blue)', 'linear-gradient(90deg top, red, blue)'],
    ['linear-gradient(to left top, red, blue)', 'linear-gradient(270deg top, red, blue)'],
    ['linear-gradient(to left bottom, red, blue)', 'linear-gradient(270deg bottom, red, blue)'],
    ['linear-gradient(to top left, red, blue)', 'linear-gradient(0deg left, red, blue)'],
    ['linear-gradient(to top right, red, blue)', 'linear-gradient(0deg right, red, blue)'],
    ['my-linear-gradient(to right, red, blue)', 'my-linear-gradient(90deg, red, blue)'],
    ['mylinear-gradient(to right, red, blue)', 'mylinear-gradient(90deg, red, blue)'],
    ["'linear-gradient(to right, red, blue)'", "'linear-gradient(90deg, red, blue)'"],
    ['linear-gradient(45deg, red, blue)', 'linear-gradient(135deg, red, blue)'],
    ['linear-gradient(red, blue)', 'linear-gradient(to top, red, blue)'],
  ],
  transform: [
    ['translateY(100%)', 'translateY(-100%)'],
    ['translate(-50%, -5%)', 'translate(-50%, -50%)'],
    ['rotate(360deg)', 'rotate(0deg)'],
    ['rotateZ(90deg)', 'rotate(90deg)'],
    ['matrix(0, 1, -1, 0, 0, 0)', 'rotate(90deg)'],
    // Next to a length, a percentage stops computedStyleMap(): in WebKit in any calc(), in Chromium in these functions.
    ['translate(-50%, calc(-100% - 12px)) scale(.9)', 'translate(-50%, calc(-100% + 12px)) scale(3)'],
    ...['round(5%, 1px)', 'mod(5%, 1px)', 'rem(5%, 1px)', 'abs(5% - 1px)', 'hypot(5%, 1px)', 'calc(1px * sign(5% - 1px))'].map(
      (x): Pair => [`translate(${x}) scale(2)`, `translate(${x}) scale(3)`],
    ),
  ],
  '-webkit-transform': [
    ['translateX(1px)', 'translateX(2px)'],
    ['translateX(round(50%, 1px))', 'translateX(round(40%, 1px))'],
  ],
  filter: [['drop-shadow(0 0 4px oklch(0.627955 0.257683 29.2339))', 'drop-shadow(0 0 4px blue)']],
  Transform: [['translateX(1px)', 'translateX(2px)']],
  'z-index': [['9999999', '10000000']],
  'background-image': [
    // The first one mixes in Oklab, the second in sRGB.
    ['linear-gradient(color-mix(in oklab, red, red), white)', 'linear-gradient(red, white)'],
    // Painted, a channel differs by up to 82 of 255.
    ['linear-gradient(in oklch, white, blue)', 'linear-gradient(in oklch, oklch(1 0 0), blue)'],
    ['linear-gradient(red, white)', 'linear-gradient(blue, white)'],
    ['radial-gradient(in oklch, oklch(1 0 0), blue)', 'radial-gradient(in oklch, white, blue)'],
    ['conic-gradient(red, blue)', 'conic-gradient(red, lime)'],
    ['linear-gradient(red, blue)', 'linear-gradient(0deg, red, blue)'],
    ['linear-gradient(to right, red, white)', 'linear-gradient(to left, red, white)'],
    ['linear-gradient(to right, red, white)', 'linear-gradient(90.4deg, red, white)'],
    ['linear-gradient(to right in oklab, red, white)', 'linear-gradient(to right in oklch, red, white)'],
    ['linear-gradient(to right, red, white 9px)', 'repeating-linear-gradient(to right, red, white 9px)'],
    ['linear-gradient(to top right, red, white)', 'linear-gradient(45deg, red, white)'],
    ['linear-gradient(to top right, red, white)', 'linear-gradient(to right, red, white)'],
    ['linear-gradient(to top right, red, white)', 'linear-gradient(to top left, red, white)'],
  ],
  'aspect-ratio': [
    ['4 / 3', '3 / 4'],
    ['4 / 3', '1.333'],
    ['4 / 3', 'auto 4 / 3'],
    ['auto 1.5', 'auto 3 / 4'],
    ['0.001', '0.0011'],
    ['1 / 1079', '1 / 1080'],
    ['0 / 0', 'calc(1 / 0)'],
  ],
  // 40px in a parent 400px wide, but nothing says how wide it is.
  'padding-inline': [
    ['max(1rem, (100% - 320px) / 2)', '40px'],
  ],
  'line-height': [
    ['1.5', '1.5em'],
    ['1.5', '24px'],
  ],
  font: [['16px/1.5 Arial', '16px/1.5em Arial']],
  'box-shadow': [
    ['0 0 4px color-mix(in srgb, black 50%, transparent)', '0 0 4px rgb(0 0 0 / 60%)'],
    ['0 0 4px red, 0 0 4px blue', '0 0 4px red'],
    ['0 0 4px light-dark(white, black)', '0 0 4px light-dark(white, red)'],
    ['0 0 4px light-dark(white, black)', '0 0 4px --other-theme()'],
  ],
};

const list = (pairs: Record<string, Pair[]>) =>
  Object.entries(pairs).flatMap(([as, list]) => list.map(([value, expected]) => ({ value, expected, as: as || undefined })));

/** The braces make it one argument, commas included. */
const same = (value: string) => `--same({${value}})`;

describe('equal', () => {
  test.each(list(EQUAL))('$value and $expected, as $as', ({ value, expected, as }) => {
    expect(same(value)).toComputeTo(expected, { as });
  });
});

describe('different', () => {
  test.each(list(DIFFERENT))('$value and $expected, as $as', ({ value, expected, as }) => {
    expect(same(value)).not.toComputeTo(expected, { as });
  });
});

// WebKit itself makes it black.
test.runIf(server.browser === 'chromium')('a colour without sRGB channels is not black', () => {
  expect(same('color(xyz calc(infinity) calc(infinity) calc(infinity))')).not.toComputeTo('black');
});

// WebKit gives no value for these, so they are compared as they are written.
test.runIf(server.browser === 'chromium')('translateX() is translate(), also with a percentage next to a length', () => {
  for (const x of ['calc(5% + 1px)', 'min(5%, 1px)', 'max(5%, 1px)', 'clamp(1px, 5%, 9px)']) {
    expect(same(`translateX(${x})`)).toComputeTo(`translate(${x})`, { as: 'transform' });
  }
});

test('transform and line-height are read before layout', () => {
  expect(compute(same('translate(-50%, 1in)'), { as: 'transform' })).toBe('translate(-50%, 96px)');
  expect(compute(same('1.5'), { as: 'line-height' })).toBe('1.5');
  expect(compute(same('16px/1.5 Arial'), { as: 'font' })).toBe('16px / 1.5 Arial');
  expect(compute(same('16px "A / B"'), { as: 'font' })).toBe('16px "A / B"');
});

describe('light-dark()', () => {
  const typed = '--typed(light-dark(white, black))';

  test('against another one, both sides count, also when the function gives a colour', () => {
    expect(typed).toComputeTo('light-dark(white, black)');
    expect(typed).not.toComputeTo('light-dark(white, red)');
    expect(typed).not.toComputeTo('light-dark(red, black)');
    expect(typed).not.toComputeTo('light-dark(red, black)', { style: { 'color-scheme': 'dark' } });
  });

  test('against another function that gives a colour, too', () => {
    expect(typed).toComputeTo('--typed(light-dark(#fff, #000))');
    expect(typed).not.toComputeTo('--typed(light-dark(white, red))');
    expect(typed).toComputeTo('--themed()');
    expect('--typed(light-dark(white, red))').not.toComputeTo('--themed()');
  });

  test('a colour that comes from :root changes side as well', () => {
    const half = '--typed(color-mix(in srgb, currentcolor 50%, transparent))';
    expect(half).toComputeTo('light-dark(rgb(17 17 17 / 50%), rgb(238 238 238 / 50%))');
    expect(half).toComputeTo('rgb(17 17 17 / 50%)');
  });

  test('so does one that comes from the body', () => {
    addCss(`
      body { color-scheme: light; color: light-dark(#222, #ddd); }
      @function --ink() { result: currentcolor; }
    `);
    expect('--ink()').toComputeTo('light-dark(#222, #ddd)', { as: 'color' });
    expect('--ink()').not.toComputeTo('light-dark(#222, red)', { as: 'color' });
  });

  test('a failure says on which side', () => {
    expect(() => expect(typed).toComputeTo('light-dark(white, red)')).toThrow(
      /to compute to light-dark\(white, red\), got rgb\(0, 0, 0\) with color-scheme: dark$/,
    );
    // Not when it fails on the side in use.
    expect(() => expect(typed).toComputeTo('light-dark(red, black)')).toThrow(/got rgb\(255, 255, 255\)$/);
  });

  test("the page's own style attributes count, and are left as they were", () => {
    const { body, documentElement: html } = document;
    const style = 'transition: none; color: light-dark(#222, #ddd)';
    html.setAttribute('style', style);
    body.removeAttribute('style');
    onTestFinished(() => html.removeAttribute('style'));
    addCss(':root { color-scheme: light !important; }');
    expect('--typed(currentcolor)').toComputeTo('light-dark(#222, #ddd)');
    expect(html.getAttribute('style')).toBe(style);
    expect(body.hasAttribute('style')).toBe(false);
  });

  test('nothing stays behind, neither on the page nor for the next call', () => {
    const page = document.documentElement.outerHTML;
    const sheets = [...document.adoptedStyleSheets];
    expect('--same(light-dark(white, black))').toComputeTo('light-dark(white, black)');
    expect(document.documentElement.outerHTML).toBe(page);
    expect(document.adoptedStyleSheets).toEqual(sheets);
    expect(compute('--same(light-dark(white, black))', { as: 'color' })).toBe('rgb(255, 255, 255)');
  });

  test('system colours and an inherited one have sides too, read through a property', () => {
    expect('--same(white)').not.toComputeTo('Canvas', { as: 'background-color' });
    expect('--same(Canvas)').toComputeTo('Canvas', { as: 'background-color' });
    addCss('body { color: light-dark(black, white); }');
    expect('--same(1px solid black)').not.toComputeTo('1px solid', { as: 'border' });
    expect('--same(1px solid)').toComputeTo('1px solid', { as: 'border' });
  });

  test('on a page that is on its dark side, too', () => {
    addCss(':root { color-scheme: dark; transition: none; }');
    const ground = compute('--same(Canvas)', { as: 'background-color' });
    expect(`--same(${ground})`).not.toComputeTo('Canvas', { as: 'background-color' });
    addCss(':root { color: light-dark(black, white); }');
    expect('--same(white)').not.toComputeTo('currentcolor', { as: 'background-color' });
  });

  test('a transition on the page does not start from the dark side', async () => {
    let transitions = 0;
    const count = () => transitions++;
    const wait = () => new Promise((done) => setTimeout(done, 60));
    document.documentElement.addEventListener('transitionrun', count);
    onTestFinished(() => document.documentElement.removeEventListener('transitionrun', count));
    await wait(); // for the events of the tests before
    transitions = 0;
    expect('--same(light-dark(white, black))').toComputeTo('light-dark(white, black)');
    await wait();
    expect(transitions).toBe(0);
  });

  test('against one colour, the side in use counts', () => {
    expect('--same(light-dark(white, black))').toComputeTo('white');
    expect('--same(light-dark(white, black))').toComputeTo('--same(white)');
    expect('--same(light-dark(white, black))').toComputeTo('black', { style: { 'color-scheme': 'dark' } });
    expect('--same(light-dark(white, black))').not.toComputeTo('black');
  });
});

test('the expected value can be a number, 0 included', () => {
  expect('--same(0)').toComputeTo(0);
  expect('--same(1.5)').toComputeTo(1.5);
  expect('--same(1)').not.toComputeTo(0);
  expect('--same({{}})').not.toComputeTo(0);
  expect(() => expect('--same(1)').toComputeTo(NaN)).toThrow('has to be CSS text or a number, not NaN');
});
