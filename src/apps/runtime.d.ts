/* Types for runtime.js (App Builder's apps, running). */
export type Fmt = '' | 'number' | 'money' | 'percent' | 'int' | 'text';
export interface Col { name: string; label?: string; kind: 'text' | 'number' | 'formula'; formula?: string; fmt?: Fmt }
export interface Block {
  id: string;
  kind: 'heading' | 'text' | 'number' | 'slider' | 'choice' | 'textin' | 'date' | 'tick' | 'items' | 'formula' | 'result' | 'chart' | 'buttons';
  /** the name formulas know it by (inputs, items, formulas, results) */ name?: string; label?: string; text?: string;
  value?: string | number; min?: number; max?: number; step?: number; fmt?: Fmt;
  options?: { label: string; value: string }[];
  cols?: Col[]; rows?: Record<string, string>[];
  formula?: string; /** a formula's value shown in the app */ show?: boolean; big?: boolean; /** a result's bar: its share of this */ of?: string;
  type?: 'bar' | 'pie'; items?: string; labelCol?: string; valueCol?: string; parts?: { label: string; formula: string }[];
  actions?: ('copy' | 'print' | 'reset')[];
}
export interface App { id: string; name: string; title: string; accent?: string; logo?: string; currency?: string; lang?: string; blocks: Block[]; words?: Record<string, string>; updated?: number }
export type Tree = unknown;
export const FUNCTIONS: string[];
export function readNumber(v: unknown, comma: boolean): number;
export function parse(src: string): Tree;
export function namesIn(tree: Tree, out?: Set<string>): Set<string>;
export function evaluate(tree: Tree, scope: Record<string, unknown>): unknown;
export function compute(app: App, vals: Record<string, unknown>, rows: Record<string, Record<string, string>[]>): { values: Record<string, unknown>; shown: Record<string, unknown>; items: Record<string, Record<string, unknown>[]> };
export function show(v: unknown, fmt: Fmt | undefined, app: App): string;
export const CSS: string;
export function mount(el: HTMLElement, app: App, opts?: { edit?: boolean; picked?: string; onPick?: (id: string) => void; onChange?: (r: ReturnType<typeof compute>) => void }): { redraw: (picked?: string) => void; summary: () => string };
