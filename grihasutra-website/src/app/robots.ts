import { base, live } from "@/config/seo";
export default function robots() {
  return {
    rules: { userAgent: "*", disallow: live ? "/api/" : "/" },
    sitemap: base ? base + "/sitemap.xml" : undefined,
  };
}
