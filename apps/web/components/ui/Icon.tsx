import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

/** Phosphor icons at the app's one weight; always decorative, so the parent carries the name. */
export function Icon({ icon: Glyph, size = 20 }: { icon: PhosphorIcon; size?: number }) {
  return <Glyph size={size} weight="regular" aria-hidden="true" focusable="false" />;
}
