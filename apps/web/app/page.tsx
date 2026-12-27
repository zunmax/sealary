import { LandingPage } from "@/components/landing/LandingPage";
import { JsonLd } from "@/components/shell/JsonLd";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

export default function HomePage() {
  return (
    <>
      <JsonLd
        data={{
          "@type": "WebSite",
          name: SITE_NAME,
          url: SITE_URL.href,
          description: SITE_DESCRIPTION,
          publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL.href },
        }}
      />
      <LandingPage />
    </>
  );
}
