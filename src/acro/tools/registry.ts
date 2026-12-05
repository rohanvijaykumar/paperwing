/**
 * The tools Paperwing draws itself (src/acro/tools/specs/). A tool without
 * a spec here still opens its BentoPDF page, as before.
 */
import type { ToolSpec } from './spec';

const modules = import.meta.glob<{ default: ToolSpec }>('./specs/*.ts', {
  eager: true,
});

const specs = new Map<string, ToolSpec>();
for (const m of Object.values(modules)) specs.set(m.default.id, m.default);

export function nativeSpec(id: string): ToolSpec | undefined {
  return specs.get(id);
}

export function nativeSpecs(): ToolSpec[] {
  return [...specs.values()];
}
