import Link from "next/link";
import { Callout } from "./Callout";

/** Says which program the code of a guide belongs to. */
export function ContinuesQuickstart() {
  return (
    <Callout>
      This code continues the program from the <Link href="/docs/developers">Quickstart</Link>.
    </Callout>
  );
}
