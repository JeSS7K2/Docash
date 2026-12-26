// Hermes no tiene `structuredClone` y DiceBear lo usa. Sus datos son JSON plano.
const host = globalThis as { structuredClone?: (value: unknown) => unknown };
if (typeof host.structuredClone !== 'function') {
  host.structuredClone = value => (value === undefined ? value : JSON.parse(JSON.stringify(value)));
}
