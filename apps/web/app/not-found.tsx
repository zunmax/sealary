import type { Metadata } from "next";
import Link from "next/link";
import { MessageScreen } from "@/components/shell/MessageScreen";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <MessageScreen title="Page not found" text="There is no page at this address.">
      <Link href="/" className="btn btn-primary">
        Go to the home page
      </Link>
    </MessageScreen>
  );
}
