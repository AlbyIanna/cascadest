/** What one call asks of the page. */
export interface Question {
  /** The CSS expression to evaluate, such as `--double(4px)`. */
  expression: string;
  /** Another expression to compare it with, evaluated on an element styled the same way. */
  expected?: string;
  /** Read the value through this property instead of as it is. */
  as?: string;
  /** Declarations on the element that makes the call. */
  style?: Record<string, string>;
}

export type Answer =
  | { actual: string; expected?: string; equivalent?: boolean; scheme?: string }
  | { problem: string };

/**
 * Runs in the page. For tests that run outside it, only this function's source text goes there: it can use
 * nothing from outside its own body, and it brings what it needs with it.
 */
export function answer({ expression, expected, as, style = {} }: Question): Answer {
  if (as && !as.startsWith('--')) as = as.toLowerCase(); // CSS takes `Transform`, the names below don't
  const RESULT = '--cascadest-result';
  const NOTHING = '--cascadest-nothing';

  const STRING = String.raw`"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'`;
  const withoutStrings = (text: string) => text.replace(new RegExp(STRING, 'g'), '""');

  const SETTING: Record<string, string> = {
    'border-style': 'solid', // or every border-width computes to 0
    'forced-color-adjust': 'none', // or every colour is the forced one
  };

  /** Set on every element while light-dark() is on one of its sides. */
  let side: Record<string, string> = {};

  /** Computed values of `properties` on a new element, removed right after. */
  function compute(declarations: Record<string, string>, properties: string[]): string[] {
    const element = document.createElement('cascadest-call');
    // Without a box, getComputedStyle() gives the computed value. With one it gives the
    // laid-out size, which other rules decide. So a `display` in `style` doesn't count.
    const box = { display: 'none' };
    for (const [property, value] of Object.entries({ ...SETTING, ...style, ...box, ...side, ...declarations })) {
      // !important, because the stylesheet under test may style every element.
      element.style.setProperty(property, value, 'important');
    }
    document.body.append(element);
    const computed = getComputedStyle(element);
    const values = properties.map((property) => {
      // Of these two getComputedStyle() gives what layout makes: a matrix, and pixels for `line-height: 1.5`.
      const beforeLayout = property.endsWith('transform') || property === 'line-height';
      return beforeLayout ? `${element.computedStyleMap().get(property) ?? ''}` : computed.getPropertyValue(property).trim();
    });
    element.remove();
    return values;
  }

  /**
   * Makes the browser compute a custom property at a fixed moment. Left alone, Chromium computes them in an
   * order that follows their names, and some calls have a value in one order and none in another. A real
   * property comes before them all, with what it reads, and z-index is among the last of those in a style.
   */
  const inTurn = (property: string) => ({ 'z-index': `var(${CSS.escape(property)})` });

  /** The value an expression stands for, or undefined where CSS finds it invalid. */
  function read(value: string, more: Record<string, string> = {}): string | undefined {
    // A custom property takes any value, so this shows the function's own result.
    // The second one tells an invalid result from an empty one: both read as ''.
    const [result, check] = compute(
      { ...more, [RESULT]: value, [`${RESULT}-check`]: `ok var(${RESULT}, ${NOTHING})`, ...inTurn(RESULT) },
      [RESULT, `${RESULT}-check`],
    );
    // Two values would be equal, both empty.
    if (!check!.startsWith('ok')) throw new Error('getComputedStyle() gives nothing on this page. Is it a mock, or is the body a shadow host?');
    return check === `ok ${NOTHING}` ? undefined : result;
  }

  /**
   * computedStyleMap() writes translateX(1px) and translate(1px) the same way, but it can fail on a
   * percentage next to a length: Chromium's page crashes when they are in round(), abs() and the like, and
   * WebKit gives nothing for any calc(). A typed function then gives the transform as it was written.
   */
  function readTransform(property: string, value: string): string {
    const list = read(`--cascadest-transform-list({${value}})`) ?? '';
    const safe = 'calc|min|max|clamp|perspective|matrix(?:3d)?|(?:translate|scale|rotate|skew)(?:3d|[xyz])?';
    if (new RegExp(String.raw`(?<![\w-])(?!(?:${safe})\()[\w-]+\(`, 'i').test(list)) return list;
    return compute({ [property]: value }, [property])[0] || list;
  }

  function readAs(property: string, value: string): string {
    if (/^(?:-webkit-)?transform$/.test(property)) return readTransform(property, value);
    const turn = property.startsWith('--') ? inTurn(property) : {};
    const [computed, lineHeight] = compute({ [property]: value, ...turn }, [property, 'line-height']) as [string, string];
    // The shorthand too has the line height in pixels, unless it is normal and left out.
    return property === 'font' && lineHeight !== 'normal' ? computed.replace(/ \/ \S+/, ` / ${lineHeight}`) : computed;
  }

  function isDeclarationValue(value: string): boolean {
    const probe = document.createElement('div');
    probe.style.setProperty(RESULT, value);
    return probe.style.length > 0;
  }

  /** Every @function in the page, imports and nested rules included. */
  function definitions() {
    const found = new Map<string, string>();
    const unreadable: string[] = []; // stylesheets from another origin can't be listed, nor those still loading
    const walk = (source: any, conditions: string[]) => {
      let rules: any[];
      try {
        rules = [...(source.cssRules ?? [])];
      } catch {
        unreadable.push(source.href);
        return;
      }
      for (const rule of rules) {
        if (rule.styleSheet === null) {
          unreadable.push(rule.href); // an @import that has not arrived
        } else if (rule.constructor.name === 'CSSFunctionRule') {
          const signature = rule.cssText.slice('@function '.length, rule.cssText.indexOf('{')).trim();
          const where = conditions.map((condition) => `"${condition}"`).join(' and ');
          if (where && found.has(rule.name)) continue;
          found.set(rule.name, signature + (where && `, only where ${where} ${conditions.length > 1 ? 'apply' : 'applies'}`));
        } else {
          const condition = rule.conditionText || rule.media?.mediaText; // the second one is for @import
          walk(rule.styleSheet ?? rule, condition ? [...conditions, condition] : conditions);
        }
      }
    };
    const sheets = new Set<CSSStyleSheet | null>(document.styleSheets);
    // WebKit leaves out a style tag until its @imports have arrived.
    for (const style of document.querySelectorAll('style')) sheets.add(style.sheet);
    for (const sheet of [...sheets, ...document.adoptedStyleSheets]) walk(sheet ?? {}, []);
    return { found, unreadable };
  }

  function explain(value: string): string {
    const invalid = 'CSS found the call or its result invalid';
    const { found, unreadable } = definitions();
    const called = [...withoutStrings(value).matchAll(/(?<![\w-])(--[^\s(),]+)\(/g)].map((match) => match[1]!);
    const name = called.find((each) => !found.has(each)) ?? called[0] ?? '';
    if (name && !found.has(name)) {
      const names = [...found.keys()].filter((other) => !other.startsWith('--cascadest-'));
      const listed = `The stylesheet defines: ${names.join(', ') || 'none'}`;
      return unreadable.length === 0
        ? `there is no @function ${name}. ${listed}`
        : `there is no @function ${name}, or ${invalid}. ${listed}, and whatever is in ${unreadable.join(', ')}`;
    }
    const signature = found.get(name);
    // The same call after its variables: a margin is computed before a z-index.
    const variables = Object.keys(style).filter((property) => property.startsWith('--'));
    const after = read(value, { 'margin-top': variables.map((variable) => `var(${CSS.escape(variable)})`).join(' ') });
    const why =
      after === undefined
        ? invalid
        : `the browser gives "${after}" if it computes the custom properties in style first, and nothing if it starts from the call`;
    return `it has no value: ${why}` + (signature ? `. Declared as ${signature}` : '');
  }

  /** What an @property in the page says its values are, such as `<length>`. */
  function syntaxOf(property: string): string | undefined {
    let syntax: string | undefined;
    const walk = (source: any) => {
      try {
        for (const rule of source.cssRules ?? []) {
          if (rule.constructor.name === 'CSSPropertyRule' && rule.name === property) syntax = rule.syntax;
          else walk(rule.styleSheet ?? rule);
        }
      } catch {} // from another origin
    };
    for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) walk(sheet);
    return syntax;
  }

  /** Whether a registered property takes the value. If not, it would read as its initial value, which looks like an answer. */
  function fits(property: string, value: string): boolean {
    const syntax = syntaxOf(property);
    if (syntax === undefined || syntax.trim() === '*') return true;
    const typed = new CSSStyleSheet();
    typed.insertRule(`@function --cascadest-registered(--v type(${syntax})) { result: var(--v); }`);
    document.adoptedStyleSheets.push(typed);
    const valid = read(`--cascadest-registered({${value}})`) !== undefined;
    document.adoptedStyleSheets.splice(document.adoptedStyleSheets.indexOf(typed), 1);
    return valid;
  }

  function evaluate(value: string): { value: string } | { problem: string } {
    if (!isDeclarationValue(value)) return { problem: `${value}: not valid CSS syntax` };
    // With `as`, in the turn of that property: some of `style` can come after it, and be computed too late to help.
    // Not where the engine then finds a circle: in WebKit a typed `1em` depends on the font size that it is about to set.
    const turn: Record<string, string> = as === undefined ? {} : { [as]: `var(${RESULT})` };
    const circle =
      /^(?:font|font-size|line-height)$/.test(as ?? '') &&
      ['1em', '1lh'].some((unit) => read(`--cascadest-length-percentage(${unit})`, turn) === undefined);
    const result = read(value, circle ? {} : turn);
    if (result === undefined) return { problem: `${value}: ${explain(value)}` };
    if (as === undefined) return { value: result };
    if (!CSS.supports(as, result)) return { problem: `${value}: its value, "${result}", is not valid for "${as}"` };
    // Without a box there is no anchor either: anchor(top) and anchor(bottom) would both read as auto.
    if (!as.startsWith('--') && /(?<![\w-])anchor(?:-size)?\(/i.test(withoutStrings(result))) {
      return { problem: `${value}: its value, "${result}", depends on an anchor, and here there is none: compare it without "as"` };
    }
    if (as.startsWith('--') && !fits(as, result)) return { problem: `${value}: its value, "${result}", is not valid for "${as}"` };
    // The browser says 0px for it everywhere but in a flex or grid item, where the two differ.
    if (/^min-(?:width|height|inline-size|block-size)$/.test(as) && result.toLowerCase() === 'auto') return { value: 'auto' };
    const computed = readAs(as, value);
    if (computed === '' && result !== '') return { problem: `${value}: the browser gives no computed value for "${as}"` };
    return { value: computed };
  }

  /**
   * Same quantity, such as `calc(50% + 16px)`, up to one unit in the last of the
   * six digits Chromium prints. Close to 0, it can be off by `nearZero`.
   */
  function sameQuantity(a: string, b: string, nearZero = 1e-6): boolean {
    const number = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi;
    if (a.replace(number, '0') !== b.replace(number, '0')) return false;
    const others = (b.match(number) ?? []).map(Number);
    return (a.match(number) ?? []).map(Number).every((x, i) => {
      const y = others[i]!;
      if (Number.isInteger(x) && Number.isInteger(y)) return x === y;
      const lastDigit = 10 ** (Math.floor(Math.log10(Math.max(Math.abs(x), Math.abs(y)))) - 5);
      return Math.abs(x - y) <= Math.max(1.01 * lastDigit, nearZero);
    });
  }

  /** Whether two values are colours, and the same one. */
  function sameColor(a: string, b: string): boolean {
    // Any colour space becomes sRGB, unclamped. Half a step of an 8-bit
    // channel is what rgb() notation itself rounds off.
    const channels = (color: string) => {
      const srgb = readAs('background-color', `color(from ${color} srgb r g b / alpha)`);
      const [r, g, b, alpha = '1'] = srgb.replace(/^color\(srgb|[/)]/g, ' ').trim().split(/\s+/);
      return [r, g, b, alpha].map((channel) => (channel === 'none' ? 0 : Number(channel)));
    };
    const other = channels(b);
    return channels(a).every((channel, i) => Math.abs(channel - other[i]!) <= 0.5 / 255 + 1e-6);
  }

  /**
   * Same text, except for comments and white space where CSS ignores them, for
   * colours written as functions, which are compared as colours, and for the
   * direction of a linear gradient, where `to right` is 90deg.
   */
  function sameText(a: string, b: string): boolean {
    let inside = '[^()]*';
    for (let level = 0; level < 5; level++) inside = String.raw`(?:[^()]|\(${inside}\))*`;
    const comments = new RegExp(String.raw`(${STRING}|url\((?!\s*["'])(?:[^)\\]|\\.)*\))|/\*[^]*?\*/`, 'gi');
    const space = new RegExp(String.raw`(${STRING})|(\s+(?=[,/)\]])|(?<=[,/([])\s+)|\s+`, 'g');
    // Not `to top right`: a corner is at 45deg only in a square.
    const direction = new RegExp(
      String.raw`(${STRING})|(?<![\w-])((?:repeating-)?linear-gradient\()(?:to (top|right|bottom|left)(?! (?:top|right|bottom|left))|([-+.\d]+)deg)([ ,])`,
      'gi',
    );
    const angles: Record<string, number> = { top: 0, right: 90, bottom: 180, left: 270 };
    const color = new RegExp(
      String.raw`(${STRING})|(?<![\w-])(?:rgba?|hsla?|hwb|(?:ok)?lab|(?:ok)?lch|color(?:-mix)?|light-dark)\(${inside}\)`,
      'gi',
    );
    const read = (text: string) => {
      const colors: string[] = [];
      const rest = text
        .replace(comments, (_, kept?: string) => kept ?? ' ')
        .replace(space, (_, kept?: string, ignored?: string) => kept ?? (ignored ? '' : ' '))
        .replace(direction, (_, kept?: string, start?: string, side?: string, angle?: string, next?: string) => {
          const degrees = side ? angles[side.toLowerCase()]! : (((Number(angle) % 360) + 360) % 360).toFixed(4);
          // Chromium leaves 180deg out, because it is the default.
          return kept ?? (Number(degrees) === 180 ? start! : `${start}${Number(degrees)}deg${next}`);
        })
        .replace(color, (found, kept?: string) => kept ?? `<color ${colors.push(found)}>`);
      return { colors, rest };
    };
    const [x, y] = [read(a), read(b)];
    // In a gradient the notation counts too: the browser can mix the same colour,
    // written as rgb() and as oklch(), in different ways.
    const inGradient = /gradient\(/i.test(x.rest);
    const computed = (color: string) => readAs('background-color', color);
    return (
      x.rest === y.rest &&
      x.colors.every((color, i) => {
        const other = y.colors[i]!;
        if (color === other) return true;
        return sameColor(color, other) && (!inGradient || sameQuantity(computed(color), computed(other)));
      })
    );
  }

  function equivalent(a: string, b: string): boolean {
    if (a === b) return true; // also a colour with an infinite channel, whose difference from itself is NaN
    // As text, because a typed function gives six digits: a z-index of 9999999 would equal 10000000.
    if (/^[+-]?\d+$/.test(a) && /^[+-]?\d+$/.test(b)) return Number(a) === Number(b);
    const cast = (type: string, value: string) => read(`--cascadest-${type}({${value}})`);

    if (cast('color', a) !== undefined && cast('color', b) !== undefined) return sameColor(a, b);
    // Numbers first: 0 is also accepted as a length, but calc(1px + 0) is invalid.
    for (const type of ['number', 'length-percentage', 'angle', 'time', 'resolution']) {
      const [x, y] = [cast(type, a), cast(type, b)];
      if (x !== undefined && y !== undefined) return sameQuantity(x, y);
      if (x !== undefined || y !== undefined) return false;
    }
    if (as === 'aspect-ratio') {
      const divided = (ratio: string) =>
        ratio.replace(/(\S+) \/ (\S+)/, (all, width, height) => (isNaN(width / height) ? all : String(width / height)));
      return sameQuantity(divided(a), divided(b), 5.1e-7); // WebKit prints six decimals: 1 / 1080 is 0.000926
    }
    return sameText(a, b);
  }

  function compare(wanted: string): Answer {
    const actual = evaluate(expression);
    if ('problem' in actual) return actual;
    const other = evaluate(wanted || ' '); // an empty value is written as a space
    if ('problem' in other) return { problem: `expected ${other.problem}` };
    return { actual: actual.value, expected: other.value, equivalent: equivalent(actual.value, other.value) };
  }

  /**
   * Whether the expected value can differ between the two sides of light-dark(). Told at the call alone:
   * a color-scheme that changes on the page starts transitions in whatever a test has rendered there.
   */
  function hasSides(wanted: string, value: string): boolean {
    // A function or a custom property may get its colour from :root, where the call doesn't see it.
    if (/--|light-dark\(/i.test(wanted + value)) return true;
    if (as === undefined) return false;
    const [light, dark] = [
      { 'color-scheme': 'light', color: 'black' },
      { 'color-scheme': 'dark', color: 'white' }, // tells a currentcolor too
    ].map((onSide) => {
      side = onSide;
      return readAs(as, wanted);
    });
    return light !== dark;
  }

  /** Compares with light-dark() on its light side and on its dark one, whatever the page is on. */
  function compareSides(wanted: string): Answer[] {
    // In the whole page, not only at the call, which may use a colour that :root gives it.
    const roots = [document.documentElement, document.body];
    const styles = roots.map((root) => ({ attribute: root.getAttribute('style'), css: root.style.cssText }));
    // Not through the attribute, which a Content-Security-Policy can refuse without an error.
    const restyle = (scheme?: string) =>
      roots.forEach(({ style }, i) => {
        style.cssText = styles[i]!.css;
        style.setProperty('transition', 'none', 'important');
        if (scheme) style.setProperty('color-scheme', scheme, 'important');
      });

    // The default text colour stays, unless the stylesheet sets one: black would not equal currentcolor on the dark side.
    const text = document.createElement('style');
    const { color } = getComputedStyle(roots[0]!);
    document.head.prepend(text); // the first layer is the weakest
    if (!text.sheet) {
      text.remove();
      return [{ problem: `${expression}: comparing with ${wanted} needs a <style>, and this page's Content-Security-Policy refuses it` }];
    }
    // As a rule added to the sheet, WebKit applies it also while an @import is loading; as the text of the tag it doesn't.
    text.sheet.insertRule(`@layer cascadest { :root { color: ${color} } }`);

    const answers = ['light', 'dark'].map((scheme) => {
      side = { 'color-scheme': scheme };
      restyle(scheme);
      return { ...compare(wanted), scheme };
    });

    side = {};
    text.remove();
    // Computed once more before transitions are allowed again, or one would start from the dark side.
    restyle();
    for (const root of roots) getComputedStyle(root).color;
    roots.forEach((root, i) => {
      const { attribute, css } = styles[i]!;
      if (attribute !== null) root.setAttribute('style', attribute);
      else if (root.hasAttribute('style')) root.removeAttribute('style'); // WebKit removes it only after this question
      if (root.style.cssText !== css) root.style.cssText = css; // the attribute was refused
    });
    return answers;
  }

  function judge(): Answer {
    for (const [property, value] of Object.entries(style)) {
      if (property.startsWith('--') ? !isDeclarationValue(value) : !CSS.supports(property, value)) {
        return { problem: `style: "${value}" is not valid for "${property}"` };
      }
    }
    if (expected === undefined) {
      const actual = evaluate(expression);
      return 'problem' in actual ? actual : { actual: actual.value };
    }
    const reply = compare(expected);
    if ('problem' in reply || !reply.equivalent) return reply;
    // light-dark() counts as the side in use. If the expected value depends on the side, both have to be equal.
    if (!hasSides(expected, reply.expected!)) return reply;
    const sides = compareSides(expected);
    const values = sides.map((onSide) => ('problem' in onSide ? onSide.problem : onSide.expected));
    if (values[0] === values[1] && !/light-dark\(/i.test(expected + reply.expected)) return reply;
    return sides.find((onSide) => 'problem' in onSide || !onSide.equivalent) ?? reply;
  }

  const unfit = {
    problem: `cascadest needs a page in Chrome 139, Safari 27.3 or later (in Vitest, its browser mode); this is ${globalThis.navigator?.userAgent}`,
  };
  // jsdom has the first, not the second.
  if (!('CSSFunctionRule' in globalThis) || !('computedStyleMap' in Element.prototype)) return unfit;

  // One typed function per kind of value. Passing a value through one of them is how the browser itself tells
  // whether it is, say, a length, and reduces it to its canonical form.
  const helpers = new CSSStyleSheet(); // which a Content-Security-Policy can't refuse, unlike a <style>
  for (const type of ['color', 'length-percentage', 'number', 'angle', 'time', 'resolution', 'transform-list']) {
    helpers.insertRule(`@function --cascadest-${type}(--v <${type}>) returns <${type}> { result: var(--v); }`);
  }
  document.adoptedStyleSheets.push(helpers);
  try {
    // Without them every value would be compared as text.
    return read('--cascadest-number(1)') === '1' ? judge() : unfit;
  } finally {
    document.adoptedStyleSheets.splice(document.adoptedStyleSheets.indexOf(helpers), 1);
  }
}
