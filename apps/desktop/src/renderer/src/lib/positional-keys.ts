/** React keys for lists with repeated items that only grow at the end, where position is part of the identity. */
export function withPositionalKeys<T>(items: readonly T[], name: (item: T) => string): Array<{ key: string; item: T }> {
  return items.map((item, position) => ({ key: `${position}-${name(item)}`, item }))
}
