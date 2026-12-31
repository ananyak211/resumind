import Link from "next/link";

const PRODUCT_LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQ" },
  { href: "/demo", label: "Sample resume" },
];

const ACCOUNT_LINKS = [
  { href: "/login", label: "Log in / Sign in" },
  { href: "/signup", label: "Get started" },
];

/** PRD 3.1 footer: Privacy, Terms, Contact, plus a designed close with product anchors. */
export function MarketingFooter() {
  return (
    <footer className="border-t border-border bg-[#dceeff]">
      <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-16">
        <div className="grid gap-10 sm:grid-cols-3">
          <div className="flex flex-col gap-3">
            <p className="text-sm font-semibold text-foreground">Product</p>
            <nav className="flex flex-col gap-2 text-sm text-muted-foreground" aria-label="Product">
              {PRODUCT_LINKS.map((link) => (
                <Link key={link.href} href={link.href} className="hover:text-foreground">
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex flex-col gap-3">
            <p className="text-sm font-semibold text-foreground">Account</p>
            <nav className="flex flex-col gap-2 text-sm text-muted-foreground" aria-label="Account">
              {ACCOUNT_LINKS.map((link) => (
                <Link key={link.href} href={link.href} className="hover:text-foreground">
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex flex-col gap-3">
            <p className="text-sm font-semibold text-foreground">Legal</p>
            <nav className="flex flex-col gap-2 text-sm text-muted-foreground" aria-label="Legal">
              <Link href="/privacy" className="hover:text-foreground">
                Privacy
              </Link>
              <Link href="/terms" className="hover:text-foreground">
                Terms
              </Link>
              <a href="mailto:hello@resumind.app" className="hover:text-foreground">
                Contact
              </a>
            </nav>
          </div>
        </div>

        <p className="font-display text-[18vw] leading-[0.8] tracking-[-0.06em] text-primary/20 sm:text-[9rem]">
          Resumind
        </p>

        <div className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>&copy; {new Date().getFullYear()} Resumind</span>
          <span className="font-italic">Free during beta. Your file stays yours.</span>
        </div>
      </div>
    </footer>
  );
}
