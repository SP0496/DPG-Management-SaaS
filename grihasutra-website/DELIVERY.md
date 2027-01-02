# GrihaSutra website delivery

## Official brand update

**Ready for review.** The existing website retains all public routes, features, integration contracts and application boundaries. The site uses the supplied horizontal wordmark and two matching app logos. The hero retains its room illustration with slightly looser headline spacing and a shorter text measure.

### Migration audit

| Area | Previous name | Current name | Result |
|---|---|---|---|
| Owner application | Previous owner brand | GrihaSutra Owner | PASSED |
| Tenant application | GrihaSutra Tenant | GrihaSutra Tenant | PASSED |
| Platform | GrihaSutra | GrihaSutra | PASSED |

Three source occurrences were identified and updated, two in site configuration and one in README. Before the change, 90 matches occurred in the 12 generated HTML documents, counting metadata and serialized framework data. After rebuilding, these documents contained 90 instances of GrihaSutra Owner. There are zero obsolete references in marketing source, generated pages or client bundles, zero technical exceptions in this site and zero obsolete names in the five supplied images. Repository search found the previous name in 26 tracked files outside this website, covering 14 documentation files, three diagnostics, eight mobile files and one file in the separate web application. Those were left untouched.

### Supplied artwork

| Original PNG | Dimensions | Project file | Placement |
|---|---|---|---|
| codex-clipboard-61268c6b-9d39-40ea-878c-7b31c80c17a9.png | 3072 × 768 | public/brand/grihasutra.png | GrihaSutra header, footer and sharing card |
| codex-clipboard-0ba96ccd-2bed-4ae0-8dd5-4afd9417b534.png | 256 × 256 | public/brand/symbol.png | Transparent symbol for /mark.png |
| codex-clipboard-75ba12ba-3fa4-4150-a019-6b17e2fc32b5.png | 1024 × 256 | public/brand/owner.png | GrihaSutra Owner showcase and owner page |
| codex-clipboard-bbff581f-772e-4fe3-92e2-a7ef4111656b.png | 1024 × 256 | public/brand/tenant.png | GrihaSutra Tenant showcase and tenant page |
| codex-clipboard-2fdc2434-12e6-4cdc-8d58-efbc65f8543d.png | 512 × 512 | public/brand/app-icon.png | Square Apple touch icon on violet |

All five original files match their source hashes. The first four have alpha channels. None includes personal records or old branding. The wide logos use responsive Next.js delivery, keeping the original proportions. The original public/logo.png remains on disk, unused. No supplied file depicts an application screen. The existing room illustration, financial example, owner dashboard and tenant phone remain labelled illustrative examples. Approved screenshots are still needed for authentic product screens.

### File changes

The five files above were added. No source assets or routes were removed.

| Modified file | Reason |
|---|---|
| src/config/site.ts | Central app names, homepage metadata and official asset paths |
| src/components/shared.tsx | Responsive wordmark and each product’s matching logo with accessible names |
| src/app/globals.css | Remove square emblem clipping, size wordmarks and refine hero text |
| src/app/layout.tsx | Load the top logo eagerly and set Apple touch icon |
| src/app/mark.png/route.tsx | Deliver the supplied transparent symbol at the existing URL |
| src/app/share.png/route.tsx | Render the official wordmark on the existing sharing card |
| tests/site.spec.ts | Verify app names, image decoding, geometry, icons and unexpected HTTP errors |
| README.md | Update owner name and asset replacement instructions |
| DELIVERY.md | Record this update and separate previous measurements |

### Responsive and functional checks

| Device | Width in CSS pixels | Result | Issues |
|---|---:|---|---|
| Phone | 320 | PASSED | No page overflow or distorted logos detected |
| Phone | 375 | PASSED | No page overflow or distorted logos detected |
| Phone | 390 | PASSED | No page overflow or distorted logos detected |
| Phone | 430 | PASSED | No page overflow or distorted logos detected |
| Tablet | 768 | PASSED | No page overflow or distorted logos detected |
| Tablet | 1024 | PASSED | No page overflow or distorted logos detected |
| Desktop | 1280 | PASSED | No page overflow or distorted logos detected |
| Desktop | 1440 | PASSED | No page overflow or distorted logos detected |
| Desktop | 1920 | PASSED | No page overflow or distorted logos detected |

| Area | Verification | Result |
|---|---|---|
| Brand migration and SEO | Search source and generated output, check owner titles, homepage description, social tags and JSON-LD | PASSED |
| Assets | Original file hashes, actual image decoding, 4:1 logo dimensions, role matching, alt text, favicon bytes and Apple icon | PASSED |
| All eleven pages and custom 404 | HTTP status, links, navigation, feature anchors, FAQ, history and mobile focus | PASSED |
| Contact and demo | Validation, pending state, intercepted error and retry, simulated acknowledgement | PASSED |
| TypeScript, lint and production build | Existing npm commands | PASSED |
| Unit and handler integration | Three tests including mocked receiver success, failure, timeout and unavailable configuration | PASSED |
| Browser suite | 19 tests in local Chrome including console, network and accessible navigation checks | PASSED |
| Accessibility | Selected axe rules at 390 and 1440 pixels plus keyboard interaction | PASSED |
| Real delivery | Approved external receivers and credentials unavailable | BLOCKED |
| Deployment | Local production preview only | NOT RUN |

Visual checks included before and after homepage renders, app showcases, features, finance, workflow, FAQ, contact, demo, footer and the social image. Local Chrome measured LCP of 1.128 s at 390px and 0.240 s at 1440px. CLS was 0.0105 and 0.0583 respectively. These are single unthrottled lab observations. Current Lighthouse scores, field data, physical device and full screen reader checks are unavailable.

The first concurrent lint and browser attempt exhausted host memory. Separate reruns passed using temporary storage on D. No dependency, database, API, environment or deployment changes were needed. The legal drafts, business approvals, shared rate limits and real receiver setup listed in LAUNCH_CHECKLIST.md still require attention.

## Scope and status

The standalone Next.js project lives in `grihasutra-website` alongside the existing applications. It is ready for preview deployment. Production requires external configuration and business approval. No deployment, database migration, live enquiry or infrastructure change was made.

## Public pages

| Page | Route | Implementation | Local Chrome verification |
|---|---|---|---|
| Home | / | Complete | PASSED |
| Features | /features | Complete | PASSED |
| For Owners | /for-owners | Complete | PASSED |
| For Tenants | /for-tenants | Complete | PASSED |
| How It Works | /how-it-works | Complete | PASSED |
| About | /about | Complete | PASSED |
| Contact | /contact | Complete, delivery unconfigured | PASSED |
| Request a Demo | /request-demo | Complete, delivery unconfigured | PASSED |
| FAQ | /faq | Complete | PASSED |
| Privacy Policy | /privacy-policy | Draft, noindex | PASSED |
| Terms and Conditions | /terms-and-conditions | Draft, noindex | PASSED |
| Custom 404 | /unknown | Complete | PASSED with HTTP 404 |

## Design and implementation

The homepage pairs a left-aligned headline with an original isometric room illustration and labelled sample records. The official horizontal logo and the GrihaSutra Owner and GrihaSutra Tenant logos come from the supplied brand package. The owner dashboard and tenant phone are illustrative React components with fictional data. Diagnostic captures are excluded to protect personal information.

The palette uses white #FFFFFF, surface #F8F9FC, ink #111111, secondary text #666666, violet #635BFF and hover #5148E5. The content area is capped at 1240px. Sticky navigation, footer, buttons, comparison rows, workflow, connected views, financial example, product showcases, feature links, FAQ and forms are shared. The two app audiences see different information for the same stay.

| Dependency | Installed |
|---|---|
| Next.js | 16.5.3 |
| React and React DOM | 19.3.1 |
| TypeScript | 5.9.3 |
| Tailwind CSS | 4.3.5 |
| Geist | 1.10.0 |
| Lucide React | 1.98.0 |
| Framer Motion | 15.1.0 |
| React Hook Form | 7.95.0 |
| Hook Form resolvers | 7.1.2 |
| Zod | 4.6.7 |
| Playwright Test | 1.66.1 |
| axe-core/playwright | 4.14.1 |
| ESLint | 9.39.5 |

npm flagged the ESLint 9 support lifecycle. Review a compatible upgrade with the Next.js lint configuration before the next dependency refresh. The installation audit reported zero vulnerabilities.

## Verification

| Check | Result | Coverage |
|---|---|---|
| Dependency installation | PASSED | npm on Node 24.22.0 |
| TypeScript | PASSED | Strict route and application types |
| ESLint | PASSED | src and tests |
| Unit tests | PASSED | Validation, normalisation, delivery and abuse controls |
| Browser tests | PASSED | Local production build, Chrome, simulated receiver states |
| Production build | PASSED | Pre-rendered public pages and server POST handlers |
| Runtime checks | PASSED | Route responses, console checks, internal links, history and anchors |
| Accessibility | PASSED | Automated axe A/AA rule selections at 390 and 1440 pixels plus Playwright keyboard checks |
| SEO | PASSED | Unique titles and descriptions, production origin simulation, nine sitemap entries, canonicals, preview noindex, draft exclusions, social metadata and software structured data |
| Live form delivery | BLOCKED | No approved receiver credentials |
| Production deployment | NOT RUN | Explicit authorisation required |
| Field data and full manual WCAG review | NOT RUN | Requires live traffic and assistive technology review |

All eleven pages and a missing route were checked for horizontal overflow at 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 CSS pixels with a 900-pixel viewport height. Desktop and phone screenshots were captured. Visual review included the homepage, demo form and tenant showcase. Tests exercised menu focus, Escape, native FAQ toggling, reduced motion, invalid forms, pending state, retry and success. Simulated timeouts and backend rejection are covered by unit tests. These checks do not establish full accessibility compliance, cross-browser compatibility or successful real delivery.

## File inventory and handoff

All website changes are in this folder. Package and lock files pin dependencies. TypeScript, PostCSS, ESLint and Playwright configurations provide build and verification settings. public contains the original images and the five official brand PNGs. src/app contains the layout, route templates, CSS, two generated image routes, sitemap, robots and POST handlers. src/components contains nav, shared sections and form. src/config contains site, content, SEO, forms and legal data. src/lib contains the submission handler. tests contains browser, unit and performance tests. Local output and secrets are excluded by .gitignore.

See [README](README.md) for local commands, integration contracts and configuration, [.env.example](.env.example) for variable names, [deployment instructions](DEPLOYMENT.md) for Vercel steps and [launch checklist](LAUNCH_CHECKLIST.md) for business inputs. No operational Supabase credentials or schema are used.

## Initial delivery measurements before the brand update

The initial browser run passed 18 tests and the unit run passed three. After the final image adjustment, the production build, lint, homepage browser checks, asset checks and both local lab cases passed again. Real requests with synthetic inputs to both unconfigured local routes returned HTTP 503.

| Local production homepage | LCP | CLS |
|---|---:|---:|
| Chrome at 390 × 900 | 1.220 s | 0.0105 |
| Chrome at 1440 × 900 | 0.604 s | 0.0041 |
| Lighthouse 13.9.1 mobile simulation | 2.2 s | 0 |

Playwright used local Chrome without artificial throttling. Earlier mobile LCP varied from 1.464 to 3.320 seconds under different machine loads. These are single lab observations. Field LCP, CLS and INP are unavailable.

Lighthouse on loopback scored 85 performance, 100 accessibility, 100 best practices and 66 SEO on the final build. The initial run scored 91, 100, 100 and 66. After updating the image priority and sizes, simulated LCP improved from 2.4 to 2.2 seconds and both image findings cleared. Total blocking time rose from 300 to 550 ms. Performance remains below the 95 target. Profile script evaluation and layout on the deployed site. The failed SEO audit was crawlability, deliberately blocked outside production. Recheck with the approved production origin. No production score is inferred.
