import Link from "next/link";
import { notFound } from "next/navigation";
import { paths, brand, owner, tenant, contact, type Path } from "@/config/site";
import { about, faq, features, resident, challenges } from "@/config/content";
import { privacy, terms } from "@/config/legal";
import { seo } from "@/config/seo";
import {
  Button,
  Connected,
  Showcase,
  Steps,
  Finance,
  FAQs,
  Rows,
  CTA,
  Grid,
} from "@/components/shared";
import Form from "@/components/form";
export const dynamicParams = false;
export const generateStaticParams = () =>
  paths.slice(1).map((p) => ({ slug: p.slice(1) }));
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  const path = ("/" + (await params).slug) as Path;
  if (!paths.includes(path)) notFound();
  return seo(path);
}
function Intro({ title, text }: { title: string; text: string }) {
  return (
    <section className="wrap intro">
      <h1>{title}</h1>
      <p>{text}</p>
    </section>
  );
}
export default async function Page({ params }: Props) {
  const { slug } = await params;
  switch (slug) {
    case "features":
      return (
        <>
          <Intro
            title="Powerful features. Simpler PG management."
            text="Manage your accommodation business through one connected platform."
          />
          <div className="wrap">
            {features.map(([Icon, id, title, , body, key, value]) => (
              <section className="detail split" id={id} key={id}>
                <div>
                  <Icon />
                  <h2>{title}</h2>
                  <p>{body}</p>
                  <Link
                    className="textLink"
                    href={
                      id === "notifications" ? "/for-tenants" : "/for-owners"
                    }
                  >
                    {id === "notifications" ? tenant : owner}
                  </Link>
                </div>
                <div className="soft example">
                  <small>Sample record</small>
                  <div className="row">
                    {key}
                    <b>{value}</b>
                  </div>
                </div>
              </section>
            ))}
          </div>
          <Finance />
          <div className="wrap pb-16">
            <Button id="demo" />
          </div>
        </>
      );
    case "for-owners":
      return (
        <>
          <Showcase full />
          <section className="soft section">
            <div className="wrap split start">
              <h2>From the morning vacancy check to month-end dues</h2>
              <Rows items={challenges} />
            </div>
          </section>
          <Grid />
          <Finance />
          <FAQs group="Owners" />
          <CTA />
        </>
      );
    case "for-tenants":
      return (
        <>
          <Showcase full personal />
          <section className="wrap section">
            <h2>What you can check during your stay</h2>
            <div className="grid md:grid-cols-2 gap-x-12 mt-8">
              {resident.map(([Icon, title, text]) => (
                <div className="feature" key={title}>
                  <Icon />
                  <div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <FAQs group="Tenants" />
          <div className="wrap pb-16">
            <Button id="contact" />
          </div>
        </>
      );
    case "how-it-works":
      return (
        <>
          <Intro
            title={"How " + brand + " works"}
            text="Follow a new resident from the first room assignment to the first rent entry."
          />
          <Steps />
          <Connected />
          <Finance />
          <CTA />
        </>
      );
    case "about":
      return (
        <>
          <Intro
            title={"About " + brand}
            text="We connect PG and hostel owners with residents through two applications for managing a property and keeping track of a stay."
          />
          <section className="wrap article">
            <Rows items={about} />
          </section>
          <Connected />
          <CTA />
        </>
      );
    case "faq":
      return (
        <>
          <Intro
            title="Frequently asked questions"
            text="Find answers about your property, your stay and the two applications."
          />
          {(Object.keys(faq) as (keyof typeof faq)[]).map((group) => (
            <FAQs key={group} group={group} />
          ))}
          <CTA />
        </>
      );
    case "contact":
    case "request-demo": {
      const demo = slug === "request-demo";
      return (
        <section className="wrap section split start formPage">
          <div>
            <h1>
              {demo
                ? "See how " + brand + " can simplify your PG operations."
                : "Contact us"}
            </h1>
            <p>
              {demo
                ? "Tell us about your property and what you’d like to see in a demonstration."
                : "Choose the topic that best matches your question. Please leave out identity documents and payment credentials."}
            </p>
            {contact.email && (
              <a href={"mailto:" + contact.email}>{contact.email}</a>
            )}
            {contact.phone && (
              <a href={"tel:" + contact.phone}>{contact.phone}</a>
            )}
          </div>
          <Form key={slug} demo={demo} />
        </section>
      );
    }
    case "privacy-policy":
    case "terms-and-conditions": {
      const policy = slug === "privacy-policy";
      return (
        <section className="wrap section article">
          <b className="accent">Draft for business and legal review</b>
          <h1>{policy ? "Privacy Policy" : "Terms and Conditions"}</h1>
          <p>
            The legal operator, registered address, effective date and contact
            details await confirmation.
          </p>
          {(policy ? privacy : terms).map(([title, text]) => (
            <article className="line" key={title}>
              <h2>{title}</h2>
              <p>{text}</p>
            </article>
          ))}
          <Button id="contact" />
        </section>
      );
    }
    default:
      notFound();
  }
}
