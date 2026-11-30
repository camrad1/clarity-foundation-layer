import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth/sign-in-page";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Clarity IQ" },
      { name: "description", content: "Private business intelligence and marketing performance reporting, connecting Google Analytics, Google Search Console and Google Ads for authorized users." },
      { property: "og:title", content: "Sign in — Clarity IQ" },
      { property: "og:description", content: "Private business intelligence and marketing performance reporting, connecting Google Analytics, Google Search Console and Google Ads for authorized users." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});
