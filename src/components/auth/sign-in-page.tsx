import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Signal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { requestSignInLink } from "@/lib/auth/sign-in-link.functions";
import { useAuthEntryRouting } from "@/hooks/use-auth-entry-routing";
import { DataNetwork } from "@/components/about/data-network";

export function AuthPage() {
  const navigate = useNavigate();
  useAuthEntryRouting();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"signin" | "forgot" | "magic">("signin");
  const [sent, setSent] = useState<string | null>(null);

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "forgot") {
        await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        setSent("If an account exists for that email, we've sent password reset instructions.");
      } else {
        // Eligibility (active user + active organization membership) is checked
        // server-side before any link is sent; the response is always identical.
        await requestSignInLink({
          data: { email, redirectTo: `${window.location.origin}/auth/callback` },
        }).catch(() => undefined);
        setSent("If an account exists for that email, we've sent a sign-in link.");
      }
      // Errors are deliberately not shown: they could reveal whether an account exists.
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      navigate({ to: "/overview" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-svh bg-surface text-surface-foreground lg:grid-cols-2">
      <aside className="public-hero-wash relative hidden overflow-hidden bg-navy-deep p-12 text-navy-foreground lg:flex lg:flex-col lg:justify-between xl:p-16">
        <Link to="/" aria-label="Clarity IQ home" className="relative flex w-fit items-center gap-3">
          <Signal className="size-6 text-signal" />
          <span className="font-display text-xl font-semibold">Clarity IQ</span>
        </Link>
        <div className="relative my-12 w-full max-w-lg">
          <h2 className="font-display text-4xl font-semibold leading-tight xl:text-5xl tracking-normal">
            Connected data.<br />Clearer insights.<br /><span className="text-signal">Better decisions.</span>
          </h2>
          <p className="mt-6 text-lg text-navy-muted">The intelligence layer built for senior living.</p>
          <div className="mt-8 max-w-sm opacity-70"><DataNetwork /></div>
        </div>
        <p className="relative text-sm text-navy-muted">Clarity creates confidence.</p>
      </aside>

      <main className="flex flex-col items-center justify-center px-6 py-10 sm:px-10">
        <Link to="/" aria-label="Clarity IQ home" className="mb-10 flex items-center gap-2 font-display text-lg font-semibold lg:hidden">
          <Signal className="size-6 text-brand" />Clarity IQ
        </Link>
        <div className="w-full max-w-sm space-y-7">
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-semibold tracking-normal">Welcome back.</h1>
            <p className="text-sm text-muted-foreground">Sign in to your Clarity IQ workspace.</p>
          </div>

          {mode !== "signin" ? (
            <div className="space-y-4">
              <p className="text-sm font-medium">
                {mode === "forgot" ? "Reset your password" : "Email me a sign-in link"}
              </p>
              {sent ? (
                <p className="text-sm text-muted-foreground">{sent}</p>
              ) : (
                <form onSubmit={sendLink} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="link-email">Work email</Label>
                    <Input
                      id="link-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={busy}>
                    {mode === "forgot" ? "Send reset instructions" : "Send sign-in link"}
                  </Button>
                </form>
              )}
              <Button
                type="button"
                variant="link"
                className="h-auto p-0"
                onClick={() => {
                  setMode("signin");
                  setSent(null);
                }}
              >
                Back to sign in
              </Button>
            </div>
          ) : (
            <>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Work email</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 text-xs"
                  onClick={() => setMode("forgot")}
                >
                  Forgot password?
                </Button>
              </div>
              <Input
                id="password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              Sign in
            </Button>
          </form>

          <div className="space-y-2">
            <Button variant="outline" className="w-full" onClick={() => setMode("magic")}>
              Email me a sign-in link
            </Button>
          </div>
            </>
          )}

          <p className="text-center text-sm text-muted-foreground break-words">
            Need access? Contact cam@onelifeseniorliving.com.
          </p>
          <nav aria-label="Public pages" className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <Link to="/" className="hover:text-foreground hover:underline">Home</Link>
            <Link to="/privacy" className="hover:text-foreground hover:underline">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-foreground hover:underline">Terms of Service</Link>
          </nav>
        </div>
      </main>
    </div>
  );
}
