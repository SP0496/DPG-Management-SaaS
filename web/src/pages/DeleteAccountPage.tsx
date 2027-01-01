import React from 'react';
import { ArrowLeft, AlertTriangle, Mail, Smartphone, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';

const DEFAULT_SUPPORT_EMAIL = 'privacy@grihasutra.in';
const SAFE_EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function getSupportEmail(): string {
  const rawSupportEmail =
    (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() || DEFAULT_SUPPORT_EMAIL;
  return SAFE_EMAIL_PATTERN.test(rawSupportEmail) ? rawSupportEmail : DEFAULT_SUPPORT_EMAIL;
}

const RETENTION_ROWS: ReadonlyArray<{
  category: string;
  action: string;
  rationale: string;
}> = [
  {
    category:
      'Account credentials & identity (full name, mobile number, email, Firebase UID, password hash)',
    action:
      'Deleted / Anonymized immediately (phone replaced with non-PII tombstone del_<id>, name set to Deleted User)',
    rationale: 'Not retained as personal data.',
  },
  {
    category:
      'Profile & KYC verification fields (emergency contact, address, occupation, ID proof type/last 4; owner business/PAN/GST/UPI/bank/gateway profile fields)',
    action: 'Cleared immediately',
    rationale: 'Not retained.',
  },
  {
    category: 'Authentication sessions & FCM push device tokens',
    action: 'Revoked / Deleted immediately',
    rationale: 'Immediate sign-out across devices.',
  },
  {
    category:
      'Anonymized financial & tenancy ledger (rent invoices, payments, payment confirmations, payment audit logs, settled booking history, encrypted owner_bank_revisions history)',
    action: 'Retained (anonymized/unlinked from active profile)',
    rationale:
      'Retained for statutory tax, accounting, dispute resolution, and audit compliance.',
  },
  {
    category:
      'Immutable deletion audit record (user_id, role, optional reason, deleted_at — zero raw PII)',
    action: 'Retained',
    rationale: 'Proves compliance with the deletion request.',
  },
];

export const DeleteAccountPage: React.FC = () => {
  const supportEmail = getSupportEmail();
  const mailSubject = 'GrihaSutra Account Deletion Request';
  const mailBody = [
    'Hello GrihaSutra Support Team,',
    '',
    'Please delete my GrihaSutra account. Here are my details for verification:',
    '',
    '- Registered +91 Mobile Number: ',
    '- Account Role (Owner / Resident): ',
    '- Confirmation that all active stays, unpaid dues, and settlements are resolved: Yes',
    '',
    'Thank you.',
  ].join('\n');

  const mailtoHref = `mailto:${supportEmail}?subject=${encodeURIComponent(
    mailSubject
  )}&body=${encodeURIComponent(mailBody)}`;

  return (
    <div className="bg-[#EAF6FF] text-[#142B4A] py-16 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        <Link
          to="/"
          className="inline-flex items-center text-sm font-semibold text-[#142B4A] hover:text-[#FF8C42] mb-8 transition-colors"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          <span>Return to Platform Home</span>
        </Link>

        <div className="border-b border-[#142B4A]/20 pb-8 mb-10">
          <div className="flex items-center space-x-3 mb-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#142B4A] text-[#FF8C42]">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-[#142B4A] tracking-tight">
                Account Deletion Request
              </h1>
              <p className="text-xs text-[#142B4A]/70 mt-1 font-medium">
                GrihaSutra &middot; GrihaSutra Kendra (Owners) &amp; GrihaSutra Tenant (Residents) &middot;{' '}
                <code className="font-mono">com.pgmanagement.saas</code>
              </p>
            </div>
          </div>
          <p className="text-[#142B4A]/85 text-sm leading-relaxed">
            This page explains how to permanently delete and anonymize your{' '}
            <strong className="text-[#142B4A]">GrihaSutra</strong> account—whether you are using{' '}
            <strong className="text-[#142B4A]">GrihaSutra Kendra</strong> (Property Owners) or{' '}
            <strong className="text-[#142B4A]">GrihaSutra Tenant</strong> (Residents)—either
            directly in the mobile app or by submitting a request after uninstalling the app.
          </p>
        </div>

        <div className="space-y-10 text-[#142B4A]/90 text-sm leading-relaxed">
          {/* Prerequisites */}
          <section className="border border-[#FF8C42]/60 bg-[#F4FAFF] p-5 rounded-md">
            <div className="flex items-start space-x-3">
              <AlertTriangle className="h-5 w-5 text-[#FF8C42] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-[#142B4A] mb-2">
                  Before You Request Deletion (Prerequisites)
                </h2>
                <p className="text-xs sm:text-sm text-[#142B4A]/85 leading-relaxed">
                  To protect residents, property owners, and financial records, account deletion
                  cannot complete while any of the following items remain open. Please resolve them
                  first:
                </p>
                <ul className="list-disc pl-5 mt-2 space-y-1 text-xs sm:text-sm text-[#142B4A]/80">
                  <li>Active, notice-given, or pending bookings (for yourself or your properties).</li>
                  <li>Unpaid open rent invoices.</li>
                  <li>Pending payment verifications.</li>
                  <li>In-flight online payments or refunds.</li>
                  <li>Unsettled checkout deposits.</li>
                </ul>
              </div>
            </div>
          </section>

          {/* Option 1: In-app deletion */}
          <section>
            <h2 className="text-lg font-semibold text-[#142B4A] mb-3 flex items-center">
              <span className="text-[#FF8C42] font-bold mr-2">1.</span>
              <Smartphone className="h-4 w-4 text-[#142B4A] mr-2 shrink-0" />
              <span>Option 1 — In-App Deletion (Fastest)</span>
            </h2>
            <p className="text-[#142B4A]/85 mb-3">
              If you still have the <strong className="text-[#142B4A]">GrihaSutra</strong> app
              installed, you can delete your account immediately without contacting support:
            </p>
            <ol className="list-decimal pl-5 space-y-2.5 text-[#142B4A]/85">
              <li>
                Sign in to the <strong className="text-[#142B4A]">GrihaSutra</strong> mobile app (
                <strong className="text-[#142B4A]">GrihaSutra Kendra</strong> for Owners or{' '}
                <strong className="text-[#142B4A]">GrihaSutra Tenant</strong> for Residents).
              </li>
              <li>
                Open <strong className="text-[#142B4A]">Profile / Account &rarr; Account Settings</strong>.
              </li>
              <li>
                Tap <strong className="text-[#142B4A]">Delete Account</strong>, review the deleted
                versus legally retained data notice, type{' '}
                <code className="bg-[#D5EBFC] px-1.5 py-0.5 rounded text-[#142B4A] font-mono text-xs font-semibold">
                  DELETE
                </code>
                , and confirm.
              </li>
              <li>
                Your account is anonymized immediately, active sessions and push tokens are
                revoked, and you are signed out automatically.
              </li>
            </ol>
          </section>

          {/* Option 2: Uninstalled app / web request */}
          <section>
            <h2 className="text-lg font-semibold text-[#142B4A] mb-3 flex items-center">
              <span className="text-[#FF8C42] font-bold mr-2">2.</span>
              <Mail className="h-4 w-4 text-[#142B4A] mr-2 shrink-0" />
              <span>Option 2 — Uninstalled App / Web Request via Email</span>
            </h2>
            <p className="text-[#142B4A]/85 mb-4">
              If you have already uninstalled the GrihaSutra app or cannot sign in, email our
              privacy support team using the pre-filled link below. Please include your registered{' '}
              <code className="bg-[#D5EBFC] px-1.5 py-0.5 rounded text-[#142B4A] font-mono text-xs">
                +91
              </code>{' '}
              mobile number, your account role (Owner or Resident), and confirmation that all active
              stays and dues are settled.
            </p>
            <div className="border border-[#142B4A]/20 bg-[#F4FAFF] p-5 rounded-md space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <a
                  href={mailtoHref}
                  className="btn-primary inline-flex items-center justify-center gap-2"
                >
                  <Mail className="h-4 w-4" />
                  <span>Request Account Deletion via Email</span>
                </a>
                <div className="text-xs text-[#142B4A]/80">
                  Or email directly:{' '}
                  <code className="bg-[#D5EBFC] px-2 py-1 rounded text-[#142B4A] font-mono text-xs font-semibold select-all">
                    {supportEmail}
                  </code>
                </div>
              </div>
              <p className="text-xs text-[#142B4A]/75 leading-relaxed">
                For security, our support team verifies ownership via your registered mobile number
                before completing manual deletion and responds within standard compliance timelines.
                To prevent unauthorized deletion requests, there is no unauthenticated web form.
              </p>
            </div>
          </section>

          {/* Data Deleted vs Legally Retained Table */}
          <section>
            <h2 className="text-lg font-semibold text-[#142B4A] mb-3 flex items-center">
              <span className="text-[#FF8C42] font-bold mr-2">3.</span>
              <span>Data Deleted vs. Legally Retained</span>
            </h2>
            <p className="text-[#142B4A]/85 mb-4">
              When your account deletion is completed, personal identity and profile data are
              removed or anonymized immediately, while anonymized financial and audit records are
              retained only as required by law:
            </p>
            <div className="overflow-x-auto border border-[#142B4A]/20 rounded-md bg-[#F4FAFF]">
              <table className="min-w-full divide-y divide-[#142B4A]/15 text-left text-xs sm:text-sm">
                <thead className="bg-[#142B4A] text-[#EAF6FF]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Data Category
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Action on Deletion
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Retention Period &amp; Rationale
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#142B4A]/15 text-[#142B4A]/85">
                  {RETENTION_ROWS.map(row => (
                    <tr key={row.category} className="align-top">
                      <td className="px-4 py-3 font-medium text-[#142B4A]">{row.category}</td>
                      <td className="px-4 py-3">{row.action}</td>
                      <td className="px-4 py-3">{row.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Related policies */}
          <section className="border-t border-[#142B4A]/20 pt-6 text-xs sm:text-sm text-[#142B4A]/80">
            <p>
              For more details on how GrihaSutra collects, secures, and processes personal data,
              please review our{' '}
              <Link
                to="/privacy-policy"
                className="font-semibold text-[#142B4A] underline hover:text-[#FF8C42] transition-colors"
              >
                Privacy Policy
              </Link>{' '}
              and{' '}
              <Link
                to="/terms-and-conditions"
                className="font-semibold text-[#142B4A] underline hover:text-[#FF8C42] transition-colors"
              >
                Terms and Conditions
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
