/** A small element builder for the native tools' UI (as app.ts's h()) */
export type Attrs = Record<
  string,
  string | boolean | undefined | ((e: Event) => void)
>;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | false | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') {
      node.addEventListener(k.replace(/^on/, '').toLowerCase(), v);
      continue;
    }
    node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c) node.append(c);
  return node;
}
