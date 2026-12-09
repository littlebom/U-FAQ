import { EMBEDDING_DIMENSIONS } from "./types";

/** The vector scaled to length 1: cosine similarity is then the dot product, and pgvector's `<=>` compares directions only. */
export function normalize(vector: readonly number[]): number[] {
  let sum = 0;
  for (const x of vector) sum += x * x;
  const length = Math.sqrt(sum);
  if (!Number.isFinite(length) || length === 0) throw new Error("cannot normalize a zero or non-finite vector");
  return vector.map((x) => x / length);
}

/** A pgvector literal (`[0.1,0.2,…]`) to send with `::vector`. Refuses a vector of the wrong size or with a non-finite number. */
export function toVectorLiteral(vector: readonly number[]): string {
  if (vector.length !== EMBEDDING_DIMENSIONS) throw new Error(`expected ${EMBEDDING_DIMENSIONS} dimensions, got ${vector.length}`);
  if (!vector.every(Number.isFinite)) throw new Error("the vector holds a number that is not finite");
  return `[${vector.join(",")}]`;
}

export function dot(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) sum += a[i] * b[i];
  return sum;
}
