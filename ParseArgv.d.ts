/**
 * Context provided to the `unknown` hook when an argument triggers it.
 */
export interface UnknownContext {
    /** * The reason the hook was triggered.
     * - `unknown`: A flag was passed that was not defined in `string`, `boolean`, or `default`.
     * - `prototype-or-control`: A security violation was caught (e.g., `__proto__` or invisible Unicode).
     * - `positional`: A positional argument (non-flag) was encountered.
     */
    reason: 'unknown' | 'prototype-or-control' | 'positional';
    /** The specific key that triggered the hook (if applicable). */
    key?: string;
    /** The parsed object path of the key (e.g., `['a', 'b']` for `--a.b`). */
    keyPath?: string[];
}

export interface ParseArgsOptions {
    /**
     * A string or array of strings of argument keys to always treat as strings.
     */
    string?: string | string[];

    /**
     * A boolean, string, or array of strings to always treat as booleans.
     * If `true` is passed, all double-hyphenated flags without equal signs will be treated as booleans.
     */
    boolean?: boolean | string | string[];

    /**
     * An object mapping string names to strings or arrays of string argument names to use as aliases.
     * Aliases are expanded symmetrically and deterministically.
     */
    alias?: Record<string, string | string[]>;

    /**
     * An object mapping string argument names to default values.
     * Supports nested/dotted paths natively.
     */
    default?: Record<string, any>;

    /**
     * When true, populate `argv._` with everything after the first non-option.
     */
    stopEarly?: boolean;

    /**
     * A function which is invoked with a command line parameter not defined in the `opts` configuration object.
     * If the function returns `false`, the unknown option is not added to `argv`.
     * * Wrapped in a try/catch sandbox for safety.
     */
    unknown?: (arg: string, context?: UnknownContext) => boolean | void;

    /**
     * When true, populate `argv['--']` with everything before the `--` marker.
     * The `argv._` array will only contain positional arguments before the `--` marker.
     */
    '--'?: boolean;
}

export interface ParsedArgs {
    /** Positional arguments that were not associated with a flag. */
    _: Array<string | number>;
    /** Arguments passed after the `--` terminator (if `opts['--']` is true). */
    '--'?: string[];
    /** Dynamically parsed flags. */
    [arg: string]: any;
}

/**
 * Secure, zero-GC, Structure-of-Arrays optimized argument parser.
 * A drop-in, enterprise-grade replacement for `minimist`.
 * * @param args - Array of CLI arguments (e.g. `process.argv.slice(2)`) or a space-separated string.
 * @param opts - Configuration options for aliases, defaults, and types.
 * @returns The parsed arguments object.
 */
export default function parseArgs(
    args: string | string[],
    opts?: ParseArgsOptions
): ParsedArgs;