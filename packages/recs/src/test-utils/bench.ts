/// <reference types="node" />
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "fs";
import { dirname, resolve } from "path";

export type BenchResult = {
  id: string;
  name: string;
  iterations: number;
  totalMs: number;
  avgMs: number;
  opsPerSec: number;
  heapDeltaBytes: number;
};

export type BenchOptions = {
  iterations: number;
  warmup?: number;
  setup?: () => void;
  teardown?: () => void;
};

const collected: BenchResult[] = [];

export function bench(id: string, name: string, fn: () => void, opts: BenchOptions): BenchResult {
  const warmup = opts.warmup ?? Math.max(1, Math.floor(opts.iterations / 10));

  if (opts.setup) opts.setup();

  for (let i = 0; i < warmup; i++) fn();

  if (global.gc) global.gc();
  const heapBefore = process.memoryUsage().heapUsed;
  const start = process.hrtime.bigint();

  for (let i = 0; i < opts.iterations; i++) fn();

  const end = process.hrtime.bigint();
  const heapAfter = process.memoryUsage().heapUsed;

  if (opts.teardown) opts.teardown();

  const totalMs = Number(end - start) / 1_000_000;
  const avgMs = totalMs / opts.iterations;
  const opsPerSec = (opts.iterations / totalMs) * 1000;

  const result: BenchResult = {
    id,
    name,
    iterations: opts.iterations,
    totalMs: round(totalMs, 4),
    avgMs: round(avgMs, 6),
    opsPerSec: round(opsPerSec, 2),
    heapDeltaBytes: heapAfter - heapBefore,
  };

  collected.push(result);
  // Structured line for CI / external diff tools.
  console.log(`[BENCH] ${JSON.stringify(result)}`);
  return result;
}

export function getCollectedResults(): BenchResult[] {
  return collected.slice();
}

export function clearCollectedResults(): void {
  collected.length = 0;
}

export function writeBaseline(filePath: string): void {
  const abs = resolve(filePath);
  if (!existsSync(dirname(abs))) mkdirSync(dirname(abs), { recursive: true });
  const payload = {
    capturedAt: new Date().toISOString(),
    nodeVersion: process.version,
    platform: process.platform,
    results: collected,
  };
  writeFileSync(abs, JSON.stringify(payload, null, 2) + "\n");
}

export function readBaseline(filePath: string): { results: BenchResult[] } | undefined {
  const abs = resolve(filePath);
  if (!existsSync(abs)) return undefined;
  return JSON.parse(readFileSync(abs, "utf8"));
}

function round(n: number, places: number): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}
