import React from 'react';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';

export const DeleteAccountPage: React.FC = () => {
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
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#142B4A] text-[#FF8C42]">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-[#142B4A] tracking-tight">
                Account Deletion Request
              </h1>
              <p className="text-xs text-[#142B4A]/70 mt-1 font-medium">
                GrihaSutra &mdash; GrihaSutra Kendra (Owners) &amp; GrihaSutra Tenant (Residents)
              </p>
            </div>
          </div>
          <p className="text-[#142B4A]/85 text-sm leading-relaxed">
            Request permanent deletion and anonymization of your GrihaSutra account.
          </p>
        </div>
      </div>
    </div>
  );
};
