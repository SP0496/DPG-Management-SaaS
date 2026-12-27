import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';

const PrivacyPolicyPage = React.lazy(() => import('./pages/PrivacyPolicyPage').then(module => ({ default: module.PrivacyPolicyPage })));
const TermsAndConditionsPage = React.lazy(() => import('./pages/TermsAndConditionsPage').then(module => ({ default: module.TermsAndConditionsPage })));
const DomainSetupGuidePage = React.lazy(() => import('./pages/DomainSetupGuidePage').then(module => ({ default: module.DomainSetupGuidePage })));
const LoginPage = React.lazy(() => import('./pages/LoginPage').then(module => ({ default: module.LoginPage })));

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <div className="flex flex-col min-h-screen bg-[#EAF6FF] text-[#142B4A] font-sans selection:bg-[#FF8C42] selection:text-[#142B4A]">
        <Navbar />
        <main className="flex-1">
          <React.Suspense fallback={null}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
              <Route path="/terms-and-conditions" element={<TermsAndConditionsPage />} />
              <Route path="/domain-setup" element={<DomainSetupGuidePage />} />
            </Routes>
          </React.Suspense>
        </main>
        <Footer />
      </div>
    </BrowserRouter>
  );
};

export default App;
