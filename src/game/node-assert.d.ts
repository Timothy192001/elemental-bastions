// Minimal typing for the node:assert/strict import used by the standalone test files (no @types/node).
declare module 'node:assert/strict' {
  interface Assert {
    (value: unknown, message?: string): void
    ok(value: unknown, message?: string): void
    equal(actual: unknown, expected: unknown, message?: string): void
    notEqual(actual: unknown, expected: unknown, message?: string): void
    deepEqual(actual: unknown, expected: unknown, message?: string): void
    throws(fn: () => unknown, message?: string): void
    match(actual: string, pattern: RegExp, message?: string): void
  }
  const assert: Assert
  export default assert
}
