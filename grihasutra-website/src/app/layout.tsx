import { GeistSans } from "geist/font/sans";
import { Nav } from "@/components/nav";
import { Logo, Footer } from "@/components/shared";
import { assets } from "@/config/site";
import { base } from "@/config/seo";
import "./globals.css";
export const metadata = {
  metadataBase: new URL(base || "http://localhost:3000"),
  icons: { icon: "/mark.png", apple: assets.appIcon },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={GeistSans.className}>
      <body id="top">
        <a href="#main" className="skip">
          Skip to content
        </a>
        <Nav>
          <Logo header />
        </Nav>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
