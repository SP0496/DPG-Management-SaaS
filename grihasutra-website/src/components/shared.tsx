import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Plus,
  BedDouble,
  Check,
  IndianRupee,
  Building2,
  Bell,
  ArrowDownUp,
} from "lucide-react";
import {
  brand,
  owner,
  tenant,
  actions,
  assets,
  social,
  pages,
  paths,
} from "@/config/site";
import { faq, steps, features } from "@/config/content";
export function Logo({ header = false }: { header?: boolean }) {
  return (
    <Link href="/" className="logo">
      <Image
        src={assets.logo}
        alt={brand}
        width={3072}
        height={768}
        sizes="(max-width: 560px) 44vw, 184px"
        loading={header ? "eager" : "lazy"}
      />
    </Link>
  );
}
export function Button({
  id,
  outline = false,
}: {
  id: keyof typeof actions;
  outline?: boolean;
}) {
  const [label, url] = actions[id];
  return (
    <Link href={url} className={"btn " + (outline ? "outlineBtn" : "")}>
      {label}
      {!outline && <ArrowRight size={18} />}
    </Link>
  );
}
export function Footer() {
  return (
    <footer>
      <div className="wrap">
        <div className="footerGrid">
          <div>
            <Logo />
            <p>A connected platform for simpler PG and hostel management.</p>
            {Object.entries(social).map(([label, url]) => (
              <a key={url} href={url}>
                {label}
              </a>
            ))}
          </div>
          {Object.entries({
            Product: [1, 2, 3, 4],
            Company: [5, 6, 7, 8],
            Legal: [9, 10],
          }).map(([title, items]) => (
            <div key={title}>
              <strong>{title}</strong>
              {items.map((i) => (
                <Link key={i} href={paths[i]}>
                  {(
                    {
                      2: owner,
                      3: tenant,
                      5: "About Us",
                      6: "Contact Us",
                      7: actions.demo[0],
                    } as Record<number, string>
                  )[i] ?? pages[paths[i]][0]}
                </Link>
              ))}
            </div>
          ))}
        </div>
        <div className="flex justify-between border-t border-gray-200 py-6 text-sm">
          © {new Date().getFullYear()} {brand}
          <a href="#top" className="flex gap-2">
            Back to top <ArrowUp size={16} />
          </a>
        </div>
      </div>
    </footer>
  );
}
export function CTA() {
  return (
    <section className="end">
      <div className="wrap split">
        <div>
          <h2>Ready to simplify your PG management?</h2>
          <p>
            See how rooms, residents and rent fit together at your property.
          </p>
        </div>
        <div className="buttons">
          <Button id="start" />
          <Button id="contact" outline />
        </div>
      </div>
    </section>
  );
}
export function Room() {
  return (
    <figure className="room">
      <Image
        src={assets.room}
        alt="Illustration of a twin-sharing PG room with a study desk"
        width={1254}
        height={1254}
        sizes="(max-width: 600px) 73vw, (max-width: 850px) 440px, (max-width: 1400px) 37vw, 514px"
        loading="eager"
        fetchPriority="high"
      />
      <div className="tag beds">
        <i>
          <BedDouble />
        </i>
        <div>
          <strong>Room 204</strong>
          <small>2 of 2 beds occupied</small>
        </div>
      </div>
      <div className="tag paid">
        <i>
          <IndianRupee />
        </i>
        <div>
          <small>Rent received</small>
          <strong>
            ₹4,500{" "}
            <span>
              <Check size={12} /> Paid
            </span>
          </strong>
        </div>
      </div>
      <figcaption>Illustration with sample data</figcaption>
    </figure>
  );
}
export function Preview({ personal = false }: { personal?: boolean }) {
  const src = personal ? assets.tenant : assets.owner;
  return (
    <figure className="preview">
      {src ? (
        <Image
          src={src}
          alt={personal ? tenant : owner}
          width={580}
          height={600}
          style={{ height: "auto" }}
        />
      ) : (
        <div className={personal ? "panel phone" : "panel"}>
          <strong className="flex gap-2 items-center">
            <Building2 size={19} />
            {personal ? tenant : owner}
          </strong>
          <div className="summary">
            {personal ? "My stay" : "Property overview"}
            <b>Lakeview PG</b>
            {personal ? "Room 204  /  Bed A" : "12 rooms  /  24 beds"}
          </div>
          {!personal && (
            <>
              <div className="flex justify-between">
                <b>Occupancy</b>22 of 24 beds
              </div>
              <div className="meter">
                {Array.from({ length: 24 }, (_, i) => (
                  <span key={i} />
                ))}
              </div>
            </>
          )}
          {(personal
            ? [
                ["June rent", "₹4,500"],
                ["Payment", "Paid"],
                ["Move-in", "16 June"],
              ]
            : [
                ["June collections", "₹1,80,000"],
                ["Room 204", "Fully occupied"],
                ["Asha R. • Bed A", "₹4,500 paid"],
              ]
          ).map(([a, b]) => (
            <div key={a} className="row">
              {a}
              <b>{b}</b>
            </div>
          ))}
          {personal && (
            <div className="flex items-center gap-2 pt-3">
              <Bell size={16} />
              Water supply check, Friday at 10 am
            </div>
          )}
        </div>
      )}
      <figcaption>
        {src ? "Application view" : "Illustrative preview with sample data"}
      </figcaption>
    </figure>
  );
}
export function Showcase({
  personal = false,
  full = false,
}: {
  personal?: boolean;
  full?: boolean;
}) {
  const Heading = full ? "h1" : "h2";
  return (
    <section className={"section " + (personal ? "soft" : "")}>
      <div className="wrap split">
        <div>
          <Image
            className="product-logo"
            src={personal ? assets.tenantLogo : assets.ownerLogo}
            alt={personal ? tenant : owner}
            width={1024}
            height={256}
            sizes="(max-width: 560px) 180px, 208px"
            loading={full ? "eager" : "lazy"}
          />
          <Heading>
            {personal
              ? "Your stay, all in one place."
              : "Run your PG with confidence."}
          </Heading>
          <p>
            {personal
              ? "Check your accommodation, room and bed details, review rent and payments, and find property notices and account information in one app."
              : "Manage multiple properties, assign rooms and beds, and keep tenant details together. Track rent, deposits and financial records across locations."}
          </p>
          <Button
            id={
              full
                ? personal
                  ? "contact"
                  : "demo"
                : personal
                  ? "tenants"
                  : "owners"
            }
          />
        </div>
        <Preview personal={personal} />
      </div>
    </section>
  );
}
export function Steps() {
  return (
    <section className="section">
      <div className="wrap">
        <h2>Get started in three simple steps.</h2>
        <ol className="steps">
          {steps.map(([Icon, title, body], i) => (
            <li key={title}>
              <Icon />
              <h3>
                {i + 1}. {title}
              </h3>
              <p>{body}</p>
            </li>
          ))}
        </ol>
        <Link className="textLink" href="/how-it-works">
          {actions.explore[0]} <ArrowRight size={18} />
        </Link>
      </div>
    </section>
  );
}
export function Connected() {
  return (
    <section className="soft section">
      <div className="wrap">
        <h2>One stay, two connected views.</h2>
        <div className="connection">
          <div>
            <h3>For PG owners</h3>
            <p>
              Assign Bed A in Room 204 in {owner}. You can see who moved in and
              what’s still available.
            </p>
            <Link href="/for-owners">{owner}</Link>
          </div>
          <strong>
            <ArrowDownUp />
            {brand}
          </strong>
          <div>
            <h3>For tenants</h3>
            <p>
              Open {tenant} to confirm Room 204 and Bed A, then check the rent
              for the first part-month stay.
            </p>
            <Link href="/for-tenants">{tenant}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
export function Finance() {
  return (
    <section className="section">
      <div className="wrap split">
        <div>
          <h2>Stay on top of your PG finances.</h2>
          <p>
            Track rent, security deposits and payment records separately. Review
            Pay & Stay entries alongside collections and calculate pro-rated
            rent for a shorter stay.
          </p>
          <Link className="textLink" href="/features#finances">
            Explore financial management <ChevronRight />
          </Link>
        </div>
        <div className="panel">
          <h3>Pro-rated rent example</h3>
          <div className="row">
            Monthly rent<b>₹9,000</b>
          </div>
          <div className="row">
            Daily rent<b>₹9,000 ÷ 30 = ₹300</b>
          </div>
          <div className="row">
            15 days<b>₹300 × 15 = ₹4,500</b>
          </div>
          <small>
            Actual amounts depend on the month and configured billing rules.
          </small>
        </div>
      </div>
    </section>
  );
}
export function FAQs({ group }: { group?: keyof typeof faq }) {
  const list = group
    ? faq[group]
    : [
        faq.General[0],
        faq.Owners[0],
        faq.Owners[4],
        faq.Tenants[0],
        faq.Platform[2],
      ];
  return (
    <section className="wrap section questions">
      <div>
        <h2>{group || "Frequently asked questions"}</h2>
        {!group && <Button id="faq" outline />}
      </div>
      <div>
        {list.map(([q, a]) => (
          <details key={q}>
            <summary>
              {q}
              <Plus size={20} />
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
export function Rows({ items }: { items: string[][] }) {
  return (
    <div>
      {items.map(([a, b]) => (
        <article className="line" key={a}>
          <strong className="text-xl">{a}</strong>
          <p>{b}</p>
        </article>
      ))}
    </div>
  );
}
export function Grid() {
  return (
    <section className="section wrap">
      <h2>Everything your PG business needs.</h2>
      <div className="grid md:grid-cols-2 gap-x-14 mt-10">
        {features.map(([Icon, id, title, text]) => (
          <Link className="feature" href={"/features#" + id} key={id}>
            <Icon />
            <div>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
            <ChevronRight size={18} />
          </Link>
        ))}
      </div>
    </section>
  );
}

