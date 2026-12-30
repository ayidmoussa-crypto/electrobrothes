import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

// Crawlers and AI shopping agents are welcome on the catalog; private and transactional areas are not indexed.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // No shoppers come from Baidu, and it crawled tens of thousands of old addresses a day. Also blocked in the Vercel firewall.
      { userAgent: "Baiduspider", disallow: "/" },
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/api/", "/cart", "/checkout", "/order/", "/review/", "/en/cart", "/en/checkout", "/en/order/", "/en/review/", "/styleguide", "/en/styleguide"],
      },
    ],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
