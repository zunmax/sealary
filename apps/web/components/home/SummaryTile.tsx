import { StatTile } from "@/components/ui/StatTile";

/** One summary tile's place in the row of four. */
export function SummaryTile(props: React.ComponentProps<typeof StatTile>) {
  return (
    <div className="span-3">
      <StatTile {...props} />
    </div>
  );
}
