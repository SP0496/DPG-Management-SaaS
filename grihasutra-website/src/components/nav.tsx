"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { Menu, X, ArrowUpRight } from "lucide-react";
import { pages, paths, actions, type Path } from "@/config/site";
export function Nav({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [open, set] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  function link(url: Path) {
    return (
      <Link
        key={url}
        aria-current={path === url ? "page" : undefined}
        href={url}
        onClick={() => set(false)}
      >
        {pages[url][0]}
      </Link>
    );
  }
  return (
    <header
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          set(false);
          toggle.current?.focus();
        }
      }}
    >
      <div className="wrap bar">
        {children}
        <button
          ref={toggle}
          className="toggle"
          aria-expanded={open}
          aria-controls="links"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => set(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav id="links" className={open ? "open" : ""}>
          {paths.slice(0, 6).map(link)}
          <span className="mobile">{link("/contact")}</span>
        </nav>
        <div className="flex items-center gap-7">
          <span className="desktop">{link("/contact")}</span>
          <Link
            aria-current={path === actions.start[1] ? "page" : undefined}
            className="btn small"
            href={actions.start[1]}
            onClick={() => set(false)}
          >
            {actions.start[0]} <ArrowUpRight size={17} />
          </Link>
        </div>
      </div>
    </header>
  );
}
