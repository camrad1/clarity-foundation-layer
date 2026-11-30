import { Link } from "@tanstack/react-router";
import { Signal } from "lucide-react";
import type { ReactNode } from "react";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background px-4 py-12">
      <article className="mx-auto max-w-3xl space-y-6 text-sm leading-relaxed text-muted-foreground [&_h2]:mt-8 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-foreground [&_li]:ml-5 [&_li]:list-disc [&_a]:text-primary [&_a]:underline">
        <Link to="/auth" className="flex items-center gap-2 text-foreground no-underline">
          <Signal className="h-5 w-5 text-primary" />
          <span className="font-semibold">Clarity IQ</span>
        </Link>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="mt-1">Last updated: {updated}</p>
        </header>
        {children}
        <footer className="border-t pt-6 text-xs">
          <Link to="/privacy">Privacy Policy</Link> · <Link to="/terms">Terms of Service</Link> · <Link to="/auth">Sign in</Link>
        </footer>
      </article>
    </div>
  );
}
