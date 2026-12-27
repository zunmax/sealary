import { DocsHome } from "@/components/docs/DocsHome";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs");

export default function DocsHomePage() {
  return <DocsHome />;
}
