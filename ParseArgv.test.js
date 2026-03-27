import { describe, test, expect } from "vitest";
import parseArgs from './ParseArgv.js';

describe('@zakkster/lite-argv core behavior', () => {
    test('positional numeric coercion and strings', () => {
        expect(parseArgs(['1', 'two', '0xFF'])._).toEqual([1, 'two', 255]);
    });

    test('null-prototype argv', () => {
        const argv = parseArgs([]);
        expect(Object.getPrototypeOf(argv)).toBe(null);
        expect(Array.isArray(argv._)).toBe(true);
    });

    test('short flags combined and string flags', () => {
        const argv = parseArgs(['-abc'], { string: ['b'] });
        expect(argv.a).toBe(true);
        expect(argv.b).toBe('');
        expect(argv.c).toBe(true);
    });

    test('short flag attached numeric -n123 and -n=123', () => {
        expect(parseArgs(['-n123']).n).toBe(123);
        expect(parseArgs(['-n=123']).n).toBe(123);
    });

    // The notorious minimist edge-case fix
    test('short flag negative next token -n -1', () => {
        expect(parseArgs(['-n', '-1']).n).toBe(-1);
    });

    test('short flag last consumes next token only', () => {
        expect(parseArgs(['-abn', '-1']).n).toBe(-1);
        const res = parseArgs(['-nab', '-1']);
        // -nab: n=true, a=true, b (last) consumes next token
        expect(res.n).toBe(true);
        expect(res.a).toBe(true);
        expect(res.b).toBe(-1);
    });

    test('long flags with = and boolean parsing', () => {
        // Without boolean declaration, values stay as strings (minimist compat)
        expect(parseArgs(['--flag=true']).flag).toBe('true');
        expect(parseArgs(['--flag=true'], {boolean:['flag']}).flag).toBe(true);
        expect(parseArgs(['--flag=false']).flag).toBe('false');
        expect(parseArgs(['--flag=false'], {boolean:['flag']}).flag).toBe(false);
    });

    test('--no- propagation to aliases', () => {
        const argv = parseArgs(['--no-foo'], { alias: { foo: ['f'] } });
        expect(argv.foo).toBe(false);
        expect(argv.f).toBe(false);
    });

    // Tests the symmetric graph normalization
    test('aliases dotted and circular groups', () => {
        const argv = parseArgs(['--a.b', '1'], { alias: { 'a.b': ['c'], c: ['d'] } });
        expect(argv.a.b).toBe(1);
        expect(argv.c).toBe(1);
        expect(argv.d).toBe(1);
    });

    test('flat dotted defaults and nested defaults', () => {
        const argv1 = parseArgs([], { default: { 'a.b': 2 } });
        expect(argv1.a.b).toBe(2);
        const argv2 = parseArgs([], { default: { a: { b: 3 } } });
        expect(argv2.a.b).toBe(3);
    });

    test('flat defaults propagate to dotted aliases', () => {
        const argv = parseArgs([], { default: { 'x.y': 5 }, alias: { 'x.y': ['z'] } });
        expect(argv.x.y).toBe(5);
        expect(argv.z).toBe(5);
    });

    // Hook safety and AAA-grade DX
    test('unknown hook blocks and receives context', () => {
        const calls = [];
        const unknown = (token, ctx) => {
            calls.push({ token, ctx });
            if (token === '--blockme') return false;
        };
        const argv = parseArgs(['--ok', '--blockme', '1'], { unknown });
        expect(argv.ok).toBe(true);
        expect(argv.blockme).toBeUndefined();
        expect(calls.length).toBeGreaterThanOrEqual(1);
        expect(calls[0].ctx).toHaveProperty('reason');
    });

    // Engine stability test
    test('unknown hook throwing blocks safely', () => {
        const unknown = () => { throw new Error('boom'); };
        const argv = parseArgs(['--x', '1'], { unknown });
        expect(argv.x).toBeUndefined();
    });

    // Security Test: Prototype Chain
    test('prototype pollution attempts blocked', () => {
        parseArgs(['--__proto__.polluted', '1']);
        expect({}.polluted).toBeUndefined();
        parseArgs(['--a.__proto__.polluted', '1']);
        expect({}.polluted).toBeUndefined();
    });

    // Security Test: Unicode Smuggling
    test('invisible unicode in keys blocked after normalization', () => {
        const key = 'a\u200B__proto__.x';
        parseArgs([`--${key}`, '1']);
        expect({}.x).toBeUndefined();
    });

    test('-- handling and stopEarly', () => {
        const r1 = parseArgs(['--', '-x', '--y'], { '--': true });
        expect(r1['--']).toEqual(['-x', '--y']);
        const r2 = parseArgs(['a', '--', 'b', 'c']);
        expect(r2._).toContain('b');
    });

    test('stopEarly true', () => {
        const r = parseArgs(['one', 'two', 'three'], { stopEarly: true });
        expect(r._).toContain('two');
    });

    test('string input coercion (convenience)', () => {
        const r = parseArgs('a b c');
        expect(r._).toEqual(['a', 'b', 'c']);
    });

    test('dotted alias to nested key', () => {
        const argv = parseArgs(['--a.b', '7'], { alias: { 'a.b': ['c'] } });
        expect(argv.a.b).toBe(7);
        expect(argv.c).toBe(7);
    });
});