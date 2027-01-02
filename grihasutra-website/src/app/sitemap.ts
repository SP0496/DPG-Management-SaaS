import { base, draft } from "@/config/seo";
import { paths } from "@/config/site";
export default function sitemap() {
  return base
    ? paths.filter((p) => !draft(p)).map((p) => ({ url: base + p }))
    : [];
}
