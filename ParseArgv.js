'use strict';

/**
  * @zakkster/lite-argv
  * Secure, low-allocation, compatibility-minded minimist alternative.
  *
  * Patches included:
  * - Invisible/control char normalization
  * - Standardized unknown hook signature and fail-safe behavior
  * - Negative numeric next-token consumption for last short flag
  * - --no- propagation to aliases
  * - Flat defaults alias propagation
  * - Deterministic alias arrays
  *
  * Export: ESM default function `parseArgs(args, opts)`.
  */

const HEX_REGEX = /^0x[0-9a-f]+$/i;
const NUM_REGEX = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(e[-+]?\d+)?$/i;
const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const toArray = (v) => (v == null ? [] : (Array.isArray(v) ? v : [v]));
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Remove control chars and common invisible Unicode characters, normalize to NFKC
const INVISIBLE = /[\u200B-\u200F\u2028-\u202F\u2060-\u206F]/g;
const normalizeSeg = (s) => {
    try {
        return String(s).normalize('NFKC').replace(/[\u0000-\u001F]/g, '').replace(INVISIBLE, '');
    } catch (e) {
        return String(s).replace(/[\u0000-\u001F]/g, '').replace(INVISIBLE, '');
    }
};

function isNumber(x) {
    if (typeof x === 'number') return true;
    if (typeof x !== 'string') return false;
    return HEX_REGEX.test(x) || NUM_REGEX.test(x);
}

function hasKey(obj, keys) {
    let o = obj;
    for (let i = 0; i < keys.length - 1; i++) {
        const k = keys[i];
        if (!hasOwn(o, k)) return false;
        o = o[k];
        if (o == null || typeof o !== 'object') return false;
    }
    return hasOwn(o, keys[keys.length - 1]);
}

function buildAliasGroups(aliasObj) {
    const groups = [];
    const seen = new Map();

    for (const [key, val] of Object.entries(aliasObj || {})) {
        const members = [key, ...toArray(val).filter(Boolean)];
        let targetIdx = -1;
        for (const m of members) {
            if (seen.has(m)) {
                targetIdx = seen.get(m);
                break;
            }
        }
        if (targetIdx === -1) {
            const set = new Set(members);
            groups.push(set);
            const idx = groups.length - 1;
            for (const m of set) seen.set(m, idx);
        } else {
            const set = groups[targetIdx];
            for (const m of members) {
                if (!set.has(m)) {
                    set.add(m);
                    seen.set(m, targetIdx);
                }
            }
        }
    }

    const aliasMap = new Map();
    for (const set of groups) {
        const arr = Array.from(set).sort();
        for (const member of arr) {
            aliasMap.set(member, Object.freeze(arr.filter((x) => x !== member)));
        }
    }
    return aliasMap;
}

function normalizeDefaults(defaults) {
    const flat = new Map();
    const nested = Object.create(null);
    for (const [k, v] of Object.entries(defaults || {})) {
        if (k.includes('.')) flat.set(k, v);
        else nested[k] = v;
    }
    return { flat, nested };
}

export default function parseArgs(inputArgs, opts = {}) {
    const args = Array.isArray(inputArgs)
        ? inputArgs.slice()
        : (typeof inputArgs === 'string' ? inputArgs.split(' ') : []);

    const flags = {
        bools: new Set(),
        strings: new Set(),
        unknownFn: typeof opts.unknown === 'function' ? opts.unknown : null,
        allBools: opts.boolean === true
    };

    const defaults = opts.default || {};
    const { flat: flatDefaults, nested: nestedDefaults } = normalizeDefaults(defaults);
    const aliases = buildAliasGroups(opts.alias);

    // Build flatDefaults alias propagation map
    const flatDefaultsAliasMap = new Map();
    for (const k of flatDefaults.keys()) {
        flatDefaultsAliasMap.set(k, aliases.has(k) ? aliases.get(k) : []);
    }

    const argv = Object.create(null);
    argv._ = [];

    const populateSet = (targetSet, input) => {
        const arr = toArray(input);
        for (let i = 0; i < arr.length; i++) {
            const key = arr[i];
            if (!key) continue;
            targetSet.add(key);
            if (aliases.has(key)) {
                for (const a of aliases.get(key)) targetSet.add(a);
            }
        }
    };

    if (!flags.allBools) populateSet(flags.bools, opts.boolean);
    populateSet(flags.strings, opts.string);

    const isBooleanKey = (key) => flags.allBools || flags.bools.has(key);
    const defaultsHas = (k) => flatDefaults.has(k) || hasKey(nestedDefaults, k.split('.'));
    const isDeclared = (k) => flags.strings.has(k) || flags.bools.has(k) || defaultsHas(k);

    const argDefined = (key, argToken) => {
        if (flags.allBools && typeof argToken === 'string' && argToken.startsWith('--') && !argToken.includes('=')) return true;
        if (isDeclared(key)) return true;
        if (aliases.has(key)) {
            for (const alias of aliases.get(key)) {
                if (isDeclared(alias)) return true;
            }
        }
        return false;
    };

    const setKey = (obj, keys, value, argContext) => {
        let o = obj;
        for (let i = 0; i < keys.length - 1; i++) {
            const rawKey = keys[i];
            const key = normalizeSeg(rawKey);

            if (!key || /[\u0000-\u001F]/.test(key) || key.includes('__proto__') || PROTOTYPE_KEYS.has(key)) {
                if (flags.unknownFn) {
                    try {
                        const ctx = { key: rawKey, keyPath: keys.slice(0, i + 1), reason: 'prototype-or-control' };
                        if (flags.unknownFn(argContext || `--${rawKey}`, ctx) === false) return;
                    } catch (err) {
                        console.warn('unknown hook threw; blocking assignment', err);
                        return;
                    }
                }
                return;
            }

            if (!hasOwn(o, key) || o[key] === undefined) {
                o[key] = Object.create(null);
            } else if (o[key] === Object.prototype || o[key] === Number.prototype || o[key] === String.prototype) {
                o[key] = Object.create(null);
            } else if (o[key] === Array.prototype) {
                o[key] = [];
            }
            o = o[key];
        }

        const rawLast = keys[keys.length - 1];
        const lastKey = normalizeSeg(rawLast);
        if (!lastKey || /[\u0000-\u001F]/.test(lastKey) || lastKey.includes('__proto__') || PROTOTYPE_KEYS.has(lastKey)) {
            if (flags.unknownFn) {
                try {
                    const ctx = { key: rawLast, keyPath: keys, reason: 'prototype-or-control' };
                    if (flags.unknownFn(argContext || `--${rawLast}`, ctx) === false) return;
                } catch (err) {
                    console.warn('unknown hook threw; blocking assignment', err);
                    return;
                }
            }
            return;
        }

        if (!hasOwn(o, lastKey) || isBooleanKey(lastKey) || typeof o[lastKey] === 'boolean') {
            o[lastKey] = value;
        } else if (Array.isArray(o[lastKey])) {
            o[lastKey].push(value);
        } else {
            o[lastKey] = [o[lastKey], value];
        }
    };

    const setArg = (key, val, argToken) => {
        if (argToken && flags.unknownFn && !argDefined(key, argToken)) {
            try {
                const ctx = { key, keyPath: key.split('.'), reason: 'unknown' };
                if (flags.unknownFn(argToken, ctx) === false) return;
            } catch (err) {
                console.warn('unknown hook threw; blocking assignment', err);
                return;
            }
        }

        const value = !flags.strings.has(key) && isNumber(val) ? Number(val) : val;
        setKey(argv, key.split('.'), value, argToken);

        if (aliases.has(key)) {
            for (const alias of aliases.get(key)) {
                setKey(argv, alias.split('.'), value, argToken);
            }
        }
    };

    if (!flags.allBools) {
        for (const b of flags.bools) setArg(b, false);
    }

    for (const [key, val] of Object.entries(defaults)) {
        if (isBooleanKey(key)) setArg(key, val);
    }

    let notFlags = [];
    const doubleDashIndex = args.indexOf('--');
    if (doubleDashIndex !== -1) {
        notFlags = args.slice(doubleDashIndex + 1);
        args.length = doubleDashIndex;
    }

    const stringsHas = (k) => flags.strings.has(k);

    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        const next = args[i + 1];

        if (!arg || typeof arg !== 'string') continue;

        if (arg.length > 2 && arg.startsWith('--') && arg.includes('=')) {
            const eqIdx = arg.indexOf('=');
            const key = arg.slice(2, eqIdx);
            let value = arg.slice(eqIdx + 1);
            if (isBooleanKey(key)) value = value !== 'false';
            setArg(key, value, arg);
            continue;
        }

        if (arg.startsWith('--no-')) {
            const key = arg.slice(5);
            setArg(key, false, arg);
            if (aliases.has(key)) {
                for (const a of aliases.get(key)) setArg(a, false, arg);
            }
            continue;
        }

        if (arg.length > 1 && arg.startsWith('--')) {
            const key = arg.slice(2);
            if (next !== undefined && typeof next === 'string' && !next.startsWith('-') && !isBooleanKey(key) && !flags.allBools) {
                setArg(key, next, arg);
                i++;
            } else if (next === 'true' || next === 'false') {
                setArg(key, next === 'true', arg);
                i++;
            } else {
                setArg(key, stringsHas(key) ? '' : true, arg);
            }
            continue;
        }

        if (arg.length > 0 && arg.startsWith('-') && arg !== '-') {
            const letters = arg.slice(1);
            for (let j = 0; j < letters.length; j++) {
                const ch = letters[j];
                const rest = j + 1 < letters.length ? letters.substring(j + 1) : '';

                if (rest.startsWith('=')) {
                    setArg(ch, rest.slice(1), arg);
                    break;
                }

                if (rest.length > 0 && NUM_REGEX.test(rest)) {
                    setArg(ch, rest, arg);
                    break;
                }

                const firstRestChar = rest.charAt(0);
                if (firstRestChar && /[^\w]/.test(firstRestChar)) {
                    setArg(ch, rest, arg);
                    break;
                }

                const isLast = j === letters.length - 1;

                if (!isLast) {
                    setArg(ch, stringsHas(ch) ? '' : true, arg);
                    continue;
                }

                const nextIsNumber = typeof next === 'string' && NUM_REGEX.test(next);
                if (next !== undefined && typeof next === 'string' && (!next.startsWith('-') || nextIsNumber) && !isBooleanKey(ch)) {
                    setArg(ch, next, arg);
                    i++;
                } else if (next === 'true' || next === 'false') {
                    setArg(ch, next === 'true', arg);
                    i++;
                } else {
                    setArg(ch, stringsHas(ch) ? '' : true, arg);
                }
            }
            continue;
        }

        if (!flags.unknownFn || flags.unknownFn(arg, { reason: 'positional' }) !== false) {
            argv._.push(stringsHas('_') || !isNumber(arg) ? arg : Number(arg));
        }
        if (opts.stopEarly) {
            for (let k = i + 1; k < args.length; k++) argv._.push(args[k]);
            break;
        }
    }

    // Apply flat defaults and propagate to aliases deterministically
    for (const [k, v] of flatDefaults.entries()) {
        const keyPath = k.split('.');
        if (!hasKey(argv, keyPath)) {
            setKey(argv, keyPath, v, undefined);
            const members = flatDefaultsAliasMap.get(k) || [];
            for (const a of members) setKey(argv, a.split('.'), v, undefined);
        }
    }

    // Apply nested defaults
    for (const [k, v] of Object.entries(nestedDefaults)) {
        const keyPath = [k];
        if (!hasKey(argv, keyPath)) {
            setKey(argv, keyPath, v, undefined);
            if (aliases.has(k)) {
                for (const a of aliases.get(k)) setKey(argv, a.split('.'), v, undefined);
            }
        }
    }

    if (opts['--']) {
        argv['--'] = notFlags;
    } else {
        for (let k = 0; k < notFlags.length; k++) argv._.push(notFlags[k]);
    }

    return argv;
}