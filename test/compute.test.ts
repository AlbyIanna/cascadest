import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { commands, page } from 'vitest/browser';
import { compute, type CallOptions } from '../src/index.js';
import { addCss } from './add-css.js';
import './css/functions.css';

describe('calling a function', () => {
  test('gives the computed value of a typed result', () => {
    expect(compute('--double(4px)')).toBe('8px');
    expect(compute('--double(1in)')).toBe('192px');
  });

  test('gives the substituted text of an untyped result', () => {
    expect(compute('--half(10px)').replace(/\s/g, '')).toBe('calc(10px/2)');
  });

  test('uses default arguments', () => {
    expect(compute('--space()')).toBe('4px');
    expect(compute('--space(3)')).toBe('12px');
  });

  test('finds functions inside @layer', () => {
    expect(compute('--turn(0.25)')).toBe('90deg');
  });

  test('takes an argument with commas in braces, as CSS does', () => {
    expect(compute('--first-font({Inter, Arial})')).toBe('Inter, Arial, sans-serif');
    expect(compute('--double(max(1px, 3px))')).toBe('6px');
  });

  test('returns an empty result as an empty string', () => {
    expect(compute('--nothing()')).toBe('');
  });

  test('takes any expression, not only one call', () => {
    expect(compute('calc(--double(4px) + --space(2))', { as: 'width' })).toBe('16px');
  });
});

describe('where the call is made', () => {
  afterEach(() => page.viewport(414, 896));

  test('style sets custom properties and the font size of the calling element', () => {
    expect(compute('--space(2)', { style: { '--gap': '10px' } })).toBe('20px');
    expect(compute('--double(1em)', { style: { 'font-size': '20px' } })).toBe('40px');
  });

  test('as reads the value through a property', () => {
    expect(compute('--half(10px)', { as: 'width' })).toBe('5px');
    expect(compute('--double(1em)', { as: 'margin' })).toBe('32px');
  });

  test('the viewport changes what media queries see', async () => {
    await page.viewport(1280, 720);
    expect(compute('--columns()')).toBe('3');
    await page.viewport(400, 600);
    expect(compute('--columns()')).toBe('1');
  });

  test('the viewport is this wide until a test changes it', () => {
    expect([innerWidth, innerHeight]).toEqual([414, 896]);
  });

  test('the body can be a container through its style, which stays', () => {
    document.body.style.containerType = 'inline-size';
    onTestFinished(() => document.body.removeAttribute('style'));
    addCss('@function --size() { result: small; @container (min-width: 300px) { result: big; } }');
    expect(compute('--size()')).toBe('big');
    expect('--size()').toComputeTo('--size()');
    expect(document.body.getAttribute('style')).toBe('container-type: inline-size;');
  });

  test('an aspect ratio on a page with a line height', () => {
    addCss('body { line-height: 1.5; } @function --ratio(--w, --h) { result: var(--w) / var(--h); }');
    expect(compute('--ratio(4, 3)', { as: 'aspect-ratio' })).toBe('4 / 3');
  });

  test('the body can be a container to query', () => {
    addCss('@function --size() { result: small; @container (min-width: 500px) { result: big; } }');
    expect(compute('--size()')).toBe('small');
    addCss('body { container-type: inline-size; width: 600px; }');
    expect(compute('--size()')).toBe('big');
  });
});

// Chromium finds it invalid (https://issues.chromium.org/issues/514021797), except when it happens to
// compute the variable first, and that depends on the variable's name. WebKit always gives a value.
describe('a variable whose value comes from the function it is passed to', () => {
  const VALUE_OR_WHY = /^4px$|: it has no value: the browser gives "4px" if it computes the custom properties in style first, and nothing/;

  function answer(call: string, options: CallOptions) {
    try {
      return compute(call, options);
    } catch (error) {
      return (error as Error).message;
    }
  }

  test.each([undefined, 'width', '--as'])('has the same answer under any name, as %s', (as) => {
    const answers = [...'abcdefghijklmnopqrstuvwxyz'].map((letter) =>
      answer(`--double(var(--${letter}))`, { as, style: { [`--${letter}`]: '--double(1px)' } }).replace(/^.*?:/, ':'),
    );
    expect([...new Set(answers)]).toEqual([expect.stringMatching(VALUE_OR_WHY)]);
  });

  test('does not fail for another that calls the function on it', () => {
    const answers = [...'abcdefghijklmnopqrstuvwxyz'].map((letter) =>
      answer('--double(1px)', { as: '--as', style: { [`--${letter}`]: '--double(var(--as))' } }),
    );
    expect([...new Set(answers)]).toEqual(['2px']);
  });

  test('can have others beside it', () => {
    const style = { 'font-size': '20px', '--a': '--nope()', '--1/2': '1px', '--x': '--double(1px)' };
    expect(answer('--double(var(--x))', { style })).toMatch(VALUE_OR_WHY);
    expect(answer('--double(calc(var(--x) + var(--y)))', { style: { '--x': '--double(1px)', '--y': '--double(-0.5px)' } })).toMatch(
      /^2px$|the browser gives "2px" if/,
    );
  });

  test('does not leave its place to a fallback', () => {
    expect(answer('--double(var(--x, 3px))', { style: { '--x': '--double(1px)' } })).toMatch(VALUE_OR_WHY);
  });

  test('never passes for the initial value of a property', () => {
    const style = { '--x': '--double(1px)', 'padding-left': 'var(--x)' };
    expect(answer('--double(var(--x))', { as: 'margin-left', style })).toMatch(VALUE_OR_WHY);
  });

  test('has a value when the parent sets the variable', () => {
    document.body.style.setProperty('--x', '--double(1px)');
    onTestFinished(() => void document.body.style.removeProperty('--x'));
    expect(compute('--double(var(--x))')).toBe('4px');
  });
});

describe('what goes wrong is said', () => {
  test('a function that does not exist', () => {
    expect(() => compute('--duble(4px)')).toThrow(
      /^--duble\(4px\): there is no @function --duble\. The stylesheet defines: --double, --half, .*--on-paper$/,
    );
    expect(() => compute('--duble(4px)')).not.toThrow('cascadest-');
  });

  test('wherever it is in the call', () => {
    expect(() => compute('calc(--duble(4px) + 1px)')).toThrow('there is no @function --duble.');
    expect(() => compute('--double(--duble(4px))')).toThrow('there is no @function --duble.');
    expect(() => compute('--double("--duble(4px)")')).toThrow('Declared as --double(');
  });

  test('something that is not a call', () => {
    expect(() => compute(8 as never)).toThrow("A call is written as in CSS, such as '--double(4px)'; this is 8");
    expect(() => compute('double(4px)')).toThrow("A call is written as in CSS, such as '--double(4px)'; this is double(4px)");
  });

  test('a keyword that every property takes', () => {
    addCss('@function --inherited() { result: inherit; } @function --first() { result: initial; }');
    expect(() => compute('--inherited()')).toThrow('has no value');
    expect(() => compute('--first()')).toThrow('has no value');
  });

  test('a place that depends on an anchor, read through a property', () => {
    addCss(`
      @function --below(--gap) { result: calc(anchor(bottom) + var(--gap)); }
      @function --wide() { result: ANCHOR-SIZE(width, 10px); }
      @function --quoted() { result: "anchor(top)"; }
    `);
    expect(() => compute('--below(8px)', { as: 'top' })).toThrow('depends on an anchor, and here there is none: compare it without "as"');
    expect(() => compute('--wide()', { as: 'width' })).toThrow('depends on an anchor');
    expect(() => expect('--below(8px)').not.toComputeTo('calc(anchor(top) + 8px)', { as: 'top' })).toThrow('depends on an anchor');
    expect('--below(8px)').not.toComputeTo('calc(anchor(top) + 8px)');
    expect('--below(8px)').toComputeTo('calc(anchor(bottom) + 8px)');
    expect(compute('--quoted()', { as: 'content' })).toBe('"anchor(top)"');
    expect(compute('--below(8px)', { as: '--place' })).toBe('calc(anchor(bottom) + 8px)');
  });

  test('a page where nothing can be read', () => {
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
    onTestFinished(() => void vi.unstubAllGlobals());
    expect(() => compute('--double(4px)')).toThrow('getComputedStyle() gives nothing on this page');
    expect(() => expect('--double(4px)').toComputeTo('999px')).toThrow('getComputedStyle() gives nothing on this page');
  });

  test('a property that the browser gives no value for', () => {
    const { computedStyleMap } = Element.prototype;
    Element.prototype.computedStyleMap = () => ({ get: () => undefined }) as never;
    onTestFinished(() => void (Element.prototype.computedStyleMap = computedStyleMap));
    expect(() => compute('--columns()', { as: 'line-height' })).toThrow('--columns(): the browser gives no computed value for "line-height"');
  });

  test('an empty argument', () => {
    // Chromium takes it and finds no value, WebKit refuses the syntax.
    expect(() => compute('--lighter(, 20%)')).toThrow(/^--lighter\(, 20%\): (it has no value|not valid CSS syntax)/);
  });

  test('a function whose condition does not apply', () => {
    expect(() => compute('--on-paper()')).toThrow(
      /^--on-paper\(\): it has no value: CSS found the call or its result invalid\. Declared as --on-paper\(\), only where "print" applies$/,
    );
  });

  test('every condition around it is named', () => {
    addCss('@supports (display: grid) { @layer a { @media print { @function --nested() { result: 0; } } } }');
    expect(() => compute('--nested()')).toThrow(/ only where "\(display: grid\)" and "print" apply$/);
  });

  test('a function that a condition overrides is still declared without it', () => {
    addCss(`
      @function --size(--n <number>) { result: var(--n); }
      @media print { @function --size(--n <number>) { result: 0; } }
    `);
    expect(() => compute('--size(red)')).toThrow(/Declared as --size\(--n <number>\)$/);
  });

  test('a wrong, missing or extra argument', () => {
    const declared = 'Declared as --double(--value <length>) returns <length>';
    expect(() => compute('--double(red)')).toThrow(declared);
    expect(() => compute('--double()')).toThrow(declared);
    expect(() => compute('--double(1px, 2px)')).toThrow(declared);
  });

  test('a value the property does not take, and an unknown property', () => {
    expect(() => compute('--brand()', { as: 'width' })).toThrow(/^--brand\(\): its value, "rgb\(102, 51, 153\)", is not valid for "width"$/);
    expect(() => compute('--double(4px)', { as: 'widht' })).toThrow('is not valid for "widht"');
  });

  test('broken syntax and a broken style', () => {
    expect(() => compute('--double(4px; x)')).toThrow(/^--double\(4px; x\): not valid CSS syntax$/);
    expect(() => compute('--double(4px)', { style: { fontSize: '20px' } })).toThrow('style: "20px" is not valid for "fontSize"');
    expect(() => compute('--space()', { style: { '--gap': '4px;' } })).toThrow('"4px;" is not valid for "--gap"');
    expect(() => compute('--space()', { style: { '--gap': '' } })).toThrow('"" is not valid for "--gap"');
  });

  test('a browser without custom functions', () => {
    const { CSSFunctionRule } = globalThis as any;
    delete (globalThis as any).CSSFunctionRule;
    onTestFinished(() => void ((globalThis as any).CSSFunctionRule = CSSFunctionRule));
    expect(() => compute('--double(4px)')).toThrow(/^cascadest needs a page in Chrome 139, Safari 27\.3 or later \(in Vitest, its browser mode\); this is Mozilla/);
  });

  test('jsdom, which has @function but computes nothing', () => {
    const { computedStyleMap } = Element.prototype;
    delete (Element.prototype as any).computedStyleMap;
    onTestFinished(() => void (Element.prototype.computedStyleMap = computedStyleMap));
    expect(() => compute('--double(4px)')).toThrow('cascadest needs a page in Chrome 139');
  });
});

test('the rest of the stylesheet stays out of the way', () => {
  addCss(`
    @function --same(--value) { result: var(--value); }
    * { width: 1px !important; transition: all 1s; box-sizing: border-box; padding: 10px; min-width: 44px; }
    body { display: flex; }
  `);
  expect(compute('--same(7px)', { as: 'width' })).toBe('7px');
  expect(compute('--same(50%)', { as: 'height' })).toBe('50%');
  expect(compute('--same(auto)', { as: 'margin-left' })).toBe('auto');
  expect(compute('--same(7px)', { as: 'border-width' })).toBe('7px');
  expect(compute('--same(translateX(7px))', { as: 'transform' })).toBe('translate(7px, 0px)');
});

test('a custom property of the page can be the one to read through, in its own case', () => {
  addCss(`
    @property --Size { syntax: "<length>"; inherits: false; initial-value: 0px; }
    @function --sum() { result: calc(1px + 2px); }
  `);
  expect(compute('--sum()', { as: '--Size' })).toBe('3px');
  expect(compute('--sum()', { as: '--size' })).toBe('calc(1px + 2px)');
});

test('the element that makes the call is the last one in the body', () => {
  addCss('@function --index() returns <number> { result: sibling-index(); }');
  const left = document.body.appendChild(document.createElement('div'));
  onTestFinished(() => left.remove());
  expect(compute('--index()')).toBe(String(document.body.children.length + 1));
});

test('the element that makes the call has no box, whatever its style says', () => {
  addCss('@function --same(--value) { result: var(--value); } * { box-sizing: border-box; padding: 10px; }');
  for (const display of ['block', 'grid', 'contents']) {
    expect('--same(8px)').not.toComputeTo('12px', { as: 'width', style: { display } });
    expect(compute('--same(repeat(2, 1fr))', { as: 'grid-template-columns', style: { display } })).toBe('repeat(2, 1fr)');
  }
  expect(compute('--same(grid)', { as: 'display' })).toBe('grid');
});

describe('stylesheets', () => {
  test('are all listed, however they got into the page', () => {
    addCss('@function --added(--n <length>) { result: var(--n); }');
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('@function --adopted(--n <length>) { result: var(--n); }');
    document.adoptedStyleSheets.push(sheet);
    onTestFinished(() => void document.adoptedStyleSheets.pop());
    expect(() => compute('--added(red)')).toThrow('Declared as --added(--n <length>)');
    expect(() => compute('--adopted(red)')).toThrow('Declared as --adopted(--n <length>)');
    expect(() => compute('--double(red)')).toThrow('Declared as --double(--value <length>)');
    addCss('@function --added(--n <angle>) { result: var(--n); }');
    expect(() => compute('--added(red)')).toThrow('Declared as --added(--n <angle>)');
  });

  test('can come from another server, which does not let them be listed', async () => {
    const far = await commands.serveCss('far.css', '@function --far() returns <length> { result: 7px; }');
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: far });
    const loaded = new Promise((done, failed) => {
      link.addEventListener('load', done);
      link.addEventListener('error', failed);
    });
    document.head.append(link);
    onTestFinished(() => link.remove());
    await loaded;
    expect(compute('--far()')).toBe('7px');
    expect(() => compute('--fra()')).toThrow(
      /^--fra\(\): there is no @function --fra, or CSS found the call or its result invalid\. The stylesheet defines: --double, .*, and whatever is in http:[^ ]*\/far\.css[^ ]*$/,
    );
    expect(() => compute('--double(red)')).toThrow(/invalid\. Declared as --double\(--value <length>\) returns <length>$/);
  });

  test('are not unreadable because of a rule that holds no others, or of a tag that is not CSS', () => {
    addCss('@property --x { syntax: "*"; inherits: false; } @font-face { font-family: X; src: local(X); }');
    const other = Object.assign(document.createElement('style'), { type: 'text/less', textContent: '@x: 1px;' });
    document.head.append(other);
    onTestFinished(() => other.remove());
    expect(() => compute('--duble(1px)')).toThrow(/^--duble\(1px\): there is no @function --duble\. The stylesheet defines: [^.]*$/);
  });

  test('can be still on their way', () => {
    addCss('@import "https://elsewhere.example/slow.css"; @import "https://elsewhere.example/slower.css";');
    expect(() => compute('--slow()')).toThrow(
      /there is no @function --slow, or .*, and whatever is in https:\/\/elsewhere.example\/slow.css, https:\/\/elsewhere.example\/slower.css$/,
    );
  });

  test('keep their conditions through an @import', async () => {
    const inner = URL.createObjectURL(
      new Blob(['@function --deep(--n <length>) { result: var(--n); } @media print { @function --paper() { result: 1; } }'], { type: 'text/css' }),
    );
    const style = document.createElement('style');
    style.textContent = `@import "${inner}" print;`;
    const loaded = new Promise((done) => style.addEventListener('load', done));
    document.head.append(style);
    onTestFinished(() => style.remove());
    await loaded;
    expect(() => compute('--deep(4px)')).toThrow('Declared as --deep(--n <length>), only where "print" applies');
    expect(() => compute('--paper()')).toThrow('only where "print" and "print" apply');
  });

  test('still work after a test has emptied the page', () => {
    const head = [...document.head.childNodes];
    document.head.replaceChildren();
    onTestFinished(() => document.head.replaceChildren(...head));
    expect(() => compute('--double(4px)')).toThrow(/there is no @function --double\. The stylesheet defines: none$/);
    addCss('@function --one() { result: 1; }');
    expect('--one()').toComputeTo('1.0');
  });
});

test('auto is not 0 as a min-width', () => {
  addCss('@function --least() { result: auto; }');
  expect('--least()').not.toComputeTo('0', { as: 'min-width' });
  expect('--least()').toComputeTo('auto', { as: 'min-width' });
});

test('a broken call does not pass as the initial value of a registered property', () => {
  addCss('@property --size { syntax: "<length>"; inherits: false; initial-value: 8px; } @function --space(--n) { result: calc(var(--n) * 4px); }');
  expect(() => compute('--space(2deg)', { as: '--size' })).toThrow('is not valid for "--size"');
  expect('--space(2)').toComputeTo('8px', { as: '--size' });
});

test('a registered property with several kinds of value', () => {
  addCss('@property --w { syntax: "<length> | auto"; inherits: false; initial-value: 8px; } @function --same(--v) { result: var(--v); }');
  expect('--same(auto)').toComputeTo('auto', { as: '--w' });
  expect(() => compute('--same(red)', { as: '--w' })).toThrow('is not valid');
});

test('1em doubled is a font size', () => {
  addCss('@function --double(--v <length>) returns <length> { result: calc(var(--v) * 2); }');
  expect('--double(1em)').toComputeTo('32px', { as: 'font-size' });
  expect(compute('--double(1lh)', { as: 'line-height' })).toMatch(/px$/);
});