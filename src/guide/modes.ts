/**
 * Latimer's Jar — the loupe and the field guide take turns.
 *
 * Both change what a tap on the jar does, so at most one is on: switching
 * either on switches the other off in the same step. Neither is part of a
 * saved jar.
 */
export type InspectMode = 'none' | 'loupe' | 'guide';
export type InspectTool = Exclude<InspectMode, 'none'>;

/** The mode after switching `tool` on or off. Pure. */
export function nextInspectMode(current: InspectMode, tool: InspectTool, on: boolean): InspectMode {
  if (on) return tool;
  return current === tool ? 'none' : current;
}
