import { docEntry, type DocHref } from "@/lib/docs/pages";
import { Card } from "./Card";
import { Cards } from "./Cards";

/** A card for each of `pages`, with its own icon, title and first sentence. */
export function PageCards({ pages }: { pages: DocHref[] }) {
  return (
    <Cards>
      {pages.map((href) => {
        const { icon, title, lede } = docEntry(href);
        return (
          <Card key={href} href={href} icon={icon} title={title}>
            {lede}
          </Card>
        );
      })}
    </Cards>
  );
}
