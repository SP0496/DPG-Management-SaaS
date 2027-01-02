import {
  Button,
  Room,
  Grid,
  Showcase,
  Steps,
  Connected,
  Finance,
  FAQs,
  CTA,
  Rows,
} from "@/components/shared";
import { base, seo } from "@/config/seo";
import { brand } from "@/config/site";
import { challenges } from "@/config/content";
import { Building2, CheckCircle2 } from "lucide-react";
export const metadata = seo("/");
export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "SoftwareApplication",
            name: brand,
            applicationCategory: "BusinessApplication",
            description: metadata.description,
            url: base || undefined,
          }).replaceAll("<", "\\u003c"),
        }}
      />
      <section className="wrap hero">
        <div>
          <div className="category">
            <Building2 size={18} />
            PG & hostel management software
          </div>
          <h1>
            Manage your PG.
            <br />
            Simplify every stay.
          </h1>
          <p>
            Manage properties, tenants, rooms and rent in one place. Keep owners
            and residents connected with {brand}.
          </p>
          <div className="buttons">
            <Button id="explore" />
            <Button id="features" outline />
          </div>
        </div>
        <Room />
      </section>
      <section className="section soft">
        <div className="wrap split start">
          <h2>Managing a PG shouldn’t be complicated.</h2>
          <Rows items={challenges} />
        </div>
      </section>
      <Grid />
      <Showcase />
      <Showcase personal />
      <Steps />
      <Connected />
      <Finance />
      <section className="section soft">
        <div className="wrap split">
          <h2>Why {brand}?</h2>
          <ul>
            {[
              "Keep room assignments and tenant records in one place, so you can put away the extra register.",
              "Review occupancy and rent together to prioritise daily follow-ups.",
              "Give residents a way to check their own records and reduce repeat questions.",
            ].map((t) => (
              <li className="flex gap-3 my-5" key={t}>
                <CheckCircle2 className="accent shrink-0" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <FAQs />
      <CTA />
    </>
  );
}
