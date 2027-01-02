export const brand = "GrihaSutra",
  owner = brand + " Owner",
  tenant = brand + " Tenant";
export const assets = {
  logo: "/brand/grihasutra.png",
  symbol: "/brand/symbol.png",
  appIcon: "/brand/app-icon.png",
  ownerLogo: "/brand/owner.png",
  tenantLogo: "/brand/tenant.png",
  room: "/room.png",
  owner: "",
  tenant: "",
};
export const social: Record<string, string> = {};
export const contact = { email: "", phone: "" };
export const pages = {
  "/": [
    "Home",
    "PG and Hostel Management Software in India",
    `Manage rooms, beds, tenants and rent with ${owner}. Give residents access to their stay and payment information with ${tenant}.`,
  ],
  "/features": [
    "Features",
    "PG Management Software Features",
    "Explore property records, bed availability, KYC, pro-rated rent, deposits and reports for paying guest accommodation.",
  ],
  "/for-owners": [
    "For Owners",
    owner + " for PG Owners",
    "See how owners manage multiple PG properties, allocate beds, maintain tenant records and follow rent collections.",
  ],
  "/for-tenants": [
    "For Tenants",
    tenant + " for Residents",
    "Find your room, bed, stay details, rent records and property notices in one tenant application.",
  ],
  "/how-it-works": [
    "How It Works",
    "How GrihaSutra Works",
    "Follow a PG from property setup to a tenant’s first stay, rent record and notification.",
  ],
  "/about": [
    "About",
    "About GrihaSutra",
    "Learn why GrihaSutra connects property management with everyday tenant needs in India.",
  ],
  "/contact": [
    "Contact",
    "Contact GrihaSutra",
    "Send a general, partnership, support or product enquiry to the GrihaSutra team.",
  ],
  "/request-demo": [
    "Get Started",
    "Request a GrihaSutra Demo",
    "Request a walkthrough of PG operations for your property size and management needs.",
  ],
  "/faq": [
    "FAQ",
    "Frequently Asked Questions",
    "Find answers about managing accommodation, tracking rent and viewing stay information.",
  ],
  "/privacy-policy": [
    "Privacy Policy",
    "Website Privacy Policy",
    "Review the draft policy covering website enquiries, information handling and privacy choices.",
  ],
  "/terms-and-conditions": [
    "Terms and Conditions",
    "Website Terms and Conditions",
    "Read draft terms for using this marketing website and its product information.",
  ],
};
export type Path = keyof typeof pages;
export const paths = Object.keys(pages) as Path[];
export const actions = {
  start: ["Get Started", "/request-demo"],
  demo: ["Request a Demo", "/request-demo"],
  explore: ["Explore GrihaSutra", "/how-it-works"],
  features: ["Discover Features", "/features"],
  owners: ["Explore Owner Features", "/for-owners"],
  tenants: ["Explore Tenant Features", "/for-tenants"],
  contact: ["Contact Us", "/contact"],
  faq: ["View All FAQs", "/faq"],
  home: ["Return to Homepage", "/"],
  more: ["Explore Features", "/features"],
} as const satisfies Record<string, readonly [string, Path]>;
