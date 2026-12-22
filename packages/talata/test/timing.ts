// Growth of parse time with input size, for the tests that no work counter
// covers. Their files run one at a time (see vitest.config.ts), since a busy
// core slows one size more than the other.

/** Fastest of `runs` calls, in milliseconds. */
export function measureFastest(run: () => void, runs: number): number {
  let fastest = Infinity;
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    run();
    fastest = Math.min(fastest, performance.now() - start);
  }
  return fastest;
}

/**
 * How many times longer `parse` takes on `make(4 * size)` than on
 * `make(size)`: 4 is linear, 16 quadratic. Stops at the first of three ratios
 * below `bound` and returns the lowest, so one slow sample does not fail a
 * test. Quadratic code stays above the bound every time.
 */
export function measureGrowth(
  make: (size: number) => string,
  parse: (text: string) => void,
  size: number,
  bound: number,
  runs = 5,
): number {
  const small = make(size);
  const large = make(4 * size);

  // Warm up, so the small size is not the one that pays for compilation.
  parse(make(Math.ceil(size / 4)));

  let ratio = Infinity;
  for (let attempt = 0; attempt < 3 && ratio >= bound; attempt++) {
    const base = measureFastest(() => {
      parse(small);
    }, runs);
    const grown = measureFastest(() => {
      parse(large);
    }, runs);
    ratio = Math.min(ratio, grown / base);
  }
  return ratio;
}
