import { Tabs } from "@/components/ui/Tabs";

type HistorySectionProps<Filter extends string> = {
  filters: readonly Filter[];
  filter: Filter;
  onFilter: (filter: Filter) => void;
  children: React.ReactNode;
};

/** The card of a history: its name and filter over the list in `children`. */
export function HistorySection<Filter extends string>({
  filters,
  filter,
  onFilter,
  children,
}: HistorySectionProps<Filter>) {
  return (
    <section className="card" aria-label="History">
      <div className="card-strip">
        <span>History</span>
        <Tabs label="Filter history" options={filters} value={filter} onChange={onFilter} />
      </div>
      <div className="card-well">{children}</div>
    </section>
  );
}
