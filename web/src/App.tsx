import React from 'react';
import { BrowserRouter, Link, Routes, Route, useLocation } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';

const PrivacyPolicyPage = React.lazy(() => import('./pages/PrivacyPolicyPage').then(module => ({ default: module.PrivacyPolicyPage })));
const TermsAndConditionsPage = React.lazy(() => import('./pages/TermsAndConditionsPage').then(module => ({ default: module.TermsAndConditionsPage })));
const DomainSetupGuidePage = React.lazy(() => import('./pages/DomainSetupGuidePage').then(module => ({ default: module.DomainSetupGuidePage })));
const LoginPage = React.lazy(() => import('./pages/LoginPage').then(module => ({ default: module.LoginPage })));

class RouteErrorBoundary extends React.Component<React.PropsWithChildren> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;

    // Reload only on request. React.lazy caches rejected imports, and a new
    // deployment may also have replaced the chunk referenced by this document.
    return (
      <section role="alert" className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-2xl font-bold">We couldn&apos;t load this page</h1>
        <p className="my-4">Check your connection and reload the page to try again.</p>
        <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
          Reload page
        </button>
        <Link to="/" className="ml-4 underline">Go home</Link>
      </section>
    );
  }
}

function RouteContent({ children }: React.PropsWithChildren) {
  const { pathname } = useLocation();
  return (
    <RouteErrorBoundary key={pathname}>
      <React.Suspense fallback={null}>{children}</React.Suspense>
    </RouteErrorBoundary>
  );
}

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <div className="flex flex-col min-h-screen bg-[#EAF6FF] text-[#142B4A] font-sans selection:bg-[#FF8C42] selection:text-[#142B4A]">
        <Navbar />
        <main className="flex-1">
          <RouteContent>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
              <Route path="/terms-and-conditions" element={<TermsAndConditionsPage />} />
              <Route path="/domain-setup" element={<DomainSetupGuidePage />} />
            </Routes>
          </RouteContent>
        </main>
        <Footer />
      </div>
    </BrowserRouter>
  );
};

export default App;
