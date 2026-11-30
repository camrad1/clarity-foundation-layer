import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth/sign-in-page";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Clarity IQ" },
      { name: "description", content: "Sign in to your private Clarity IQ workspace for senior living performance intelligence." },
      { property: "og:title", content: "Sign in — Clarity IQ" },
      { property: "og:description", content: "Sign in to your private Clarity IQ workspace for senior living performance intelligence." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});
