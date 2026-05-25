export interface Rng {
  nextFloat(): number;
  nextInt(minInclusive: number, maxExclusive: number): number;
  choice<T>(arr: T[]): T;
  shuffleInPlace<T>(arr: T[]): void;
}

export function createRng(seed: number): Rng {
  let t = seed >>> 0;

  const next = (): number => {
    t += 0x6d2b79f5;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };

  return {
    nextFloat: next,
    nextInt(minInclusive, maxExclusive) {
      if (maxExclusive <= minInclusive) {
        return minInclusive;
      }
      const span = maxExclusive - minInclusive;
      return minInclusive + Math.floor(next() * span);
    },
    choice<T>(arr: T[]): T {
      if (arr.length === 0) {
        throw new Error("Cannot choose from empty array.");
      }
      return arr[this.nextInt(0, arr.length)] as T;
    },
    shuffleInPlace<T>(arr: T[]): void {
      for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = this.nextInt(0, i + 1);
        const tmp = arr[i];
        arr[i] = arr[j] as T;
        arr[j] = tmp as T;
      }
    }
  };
}

