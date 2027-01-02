import type { Metadata } from "next";
import { brand, pages, type Path } from "./site";
export const base = process.env.NEXT_PUBLIC_SITE_URL
  ? new URL(process.env.NEXT_PUBLIC_SITE_URL).origin
  : "";
export const live =
  !!base &&
  base.startsWith("https://") &&
  process.env.VERCEL_ENV === "production";
export const draft = (url: string) =>
  ["/privacy-policy", "/terms-and-conditions"].includes(url);
export function seo(url: Path): Metadata {
  const [, label, description] = pages[url],
    title = label.includes(brand) ? label : label + " | " + brand;
  return {
    title,
    description,
    robots: { index: live && !draft(url), follow: live },
    alternates: base ? { canonical: base + url } : undefined,
    openGraph: {
      title,
      description,
      siteName: brand,
      type: "website",
      url: base ? base + url : undefined,
      images: [base + "/share.png"],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [base + "/share.png"],
    },
  };
}
