# Tenant UI fix priority

The issue groups below map to the audit and evidence tables. Each row is a separately identifiable defect. A code can appear on multiple screens because the UI is reused.

| Priority | Group | Defect | Acceptance check |
|---|---|---|---|
| P0 | H | Dark inherited stack background hides dark title and Back | White header and visible navigation on all six stack entries |
| P1 | T | Branding competes with bell and avatar | No overlap at 320 dp and large text |
| P1 | T | My Room and Payments truncate on narrow tabs | Full labels or Room and Rent at compact widths |
| P1 | D | Drawer reads stack name as active tab | Highlight follows selected child |
| P1 | D | Drawer account text has poor contrast | Opaque white resident card |
| P1 | D | Fixed rows and header crowd drawer actions | Scroll from brand through Logout |
| P1 | D | Android Back leaves logout dialog open | Cancel without signing out |
| P1 | R | Dashboard columns split Floor and currency | Reflow to label and value rows |
| P1 | R | Rent, deposit and invoice ID lose horizontal space | Stack summary cards and move badge below ID |
| P1 | R | Room and bed headings compete at large sizes | Stack on compact displays |
| P1 | R | Pair values break inside long financial and contact rows | Move intact value to next line where it fits |
| P1 | B | Four complaint totals split words | Two-column counts |
| P1 | B | Back from complaint history leaves the complaints screen | Return to complaint overview and reset filter |
| P1 | S | Small link, item and choice targets | 44 dp minimum target, disabled and selected state |
| P1 | S | Badges shrink inside rows | Keep short status words intact |
| P1 | H | Security badge extends beyond Settings card | Stack heading and badge, constrain switch copy |
| P1 | H | PIN dialogs lack hardware dismissal and scroll | Tenant-only scroll and Back while idle |
| P2 | S | Unannounced field errors and progress | Announce validation and label spinners |
| P2 | A | Notice title and weekday compete with priority badges | Wrap header row |
| P2 | A | Fixed-width meal labels constrain menu data | Place meal above content |
| P2 | T | Light purple buttons and gray secondary copy have marginal contrast | Use deeper Tenant action and secondary colors |

## Additional findings during retest

| Priority | Group | Defect | Disposition |
|---|---|---|---|
| P2 | R | Raw enum separators appeared in invoice, revision, transfer and deposit labels | Fixed in display strings only |
| P2 | K | Shared startup branding names Kendra before the Tenant portal is chosen | NEEDS DESIGN CONFIRMATION. A brand-neutral startup asset would also affect Owner |

22 fixes implemented across 23 findings. The last finding is open. Implementation does not prove every conditional state has been visually verified.

## Review boundaries

Keep the existing four visible tabs and Complaints entry points. Changing the navigation model, inventing a support destination or adding unsupported submission flows needs product guidance. The code changes target display and interaction only. Test coverage and outstanding conditional states are tracked in the visual QA report.
