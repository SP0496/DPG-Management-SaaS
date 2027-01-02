# GrihaSutra marketing website

An independent public website for PG and hostel operators and residents in India. It presents GrihaSutra Owner and GrihaSutra Tenant. No access to the operational database, authentication service, mobile app or existing web app is needed.

## Run locally

Use Node 24 and npm 11 (tested on Windows with Chrome). From this directory run

```sh
npm ci
npm run dev
```

Open http://localhost:3000. No environment variables are needed to browse or test offline delivery states. Stop development before testing a release.

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run start
```

The production server defaults to port 3000. Playwright starts the built site on port 3210. Close any old process on that port before testing. Tests use installed Chrome by default. For bundled Chromium run `npx playwright install chromium` and set PW_CHANNEL to chromium. Run tests in a non-production environment with no real integrations. Browser delivery is intercepted and handler delivery uses an isolated mock. Screenshots are in test-results. The local performance test observes initial paint and shifts without network or CPU throttling. It is not field monitoring.

## Code and content

Next.js App Router, strict TypeScript and React render static marketing routes. Tailwind CSS and custom properties in src/app/globals.css set the design tokens. Geist is packaged locally. Lucide supplies icons. Framer Motion handles submit feedback with reduced motion support. React Hook Form and Zod share field rules.

- src/app/page.tsx holds the homepage. src/app/[slug]/page.tsx statically generates the other ten routes. Add paths in src/config/site.ts and implement the matching slug. Keep navigation and footer ordering in sync.
- src/components contains navigation, reusable sections, illustrative previews and forms. src/config/content.ts holds capabilities, steps and FAQs. src/config/legal.ts holds draft copy.
- src/config/site.ts holds brand names, page metadata, CTA destinations, contacts, social links and assets. Add only verified public contact details and HTTPS social URLs.
- public/brand holds the five original PNGs. The horizontal logo appears in navigation, the footer and share.png. The transparent symbol serves mark.png and the square app icon serves Apple devices. Keep the 4:1 proportions of the main and product logos. The previous public/logo.png remains unused. public/room.png is the existing illustration.
- Set assets.owner and assets.tenant to approved public PNG paths beginning with / to replace sample interfaces. Check dimensions, text alternatives, captions and personal data before publishing.
- src/config/seo.ts controls canonical URLs and draft exclusions. The sitemap is empty without a configured origin. Only a Vercel production build with an HTTPS site URL enables indexing. Draft pages stay excluded.
- src/config/forms.ts defines both contracts. src/lib/submit.ts handles forwarding. tests covers validation, integration, navigation, layouts, axe and local lab measurements.

## Form integration

Copy .env.example to .env.local for authorised development configuration. Never commit .env.local. Rebuild after configuring the public origin.

| Variable | Meaning |
|---|---|
| NEXT_PUBLIC_SITE_URL | Approved public HTTPS origin |
| CONTACT_API_URL | Private HTTPS contact receiver |
| DEMO_API_URL | Private HTTPS demonstration receiver |
| FORM_API_TOKEN | Server-only bearer credential for both |

POST JSON to /api/contact or /api/request-demo. Both accept name, email, phone and city strings. Contact adds topic and message. Demo adds business, properties and beds as positive integer strings with up to seven digits and optional requirements. The website honeypot must stay blank. The server normalises Indian mobile numbers to +91 format and drops the trap before forwarding. Never send documents or financial credentials.

The receiver must accept bearer authentication, JSON and an Idempotency-Key, persist the enquiry and return a 2xx JSON response with `{"ok":true}` within eight seconds. Redirects are rejected. An approved standalone Supabase Edge Function could implement this contract. No Supabase keys, existing tables or schema changes are required.

Invalid requests return 400 or 415. Unconfigured delivery returns 503. Failed or unconfirmed delivery returns 502. The form retains input for retry. An upstream timeout can occur after acceptance. Deduplicate at the receiver across time windows and instances.

The in-memory guard allows ten requests per minute per Vercel forwarded IP per warm instance, sharing a local bucket outside Vercel. Identical pending or accepted requests return 409 for up to one minute. Excess requests return 429. Cold starts and parallel instances reset or split state. Configure shared edge limits before launch. No personal data is logged by these handlers.

## Troubleshooting

- For 503 check the matching HTTPS URL and token. For 502 verify the acknowledgement body, endpoint availability and credentials without printing submitted data.
- If metadata points to localhost, set the site URL and rebuild. A preview should remain noindex.
- If npm times out, restore registry connectivity and retry npm ci. Use the included lockfile. For missing browser errors check the selected channel.
- See DEPLOYMENT.md and LAUNCH_CHECKLIST.md for release steps and outstanding approvals.
