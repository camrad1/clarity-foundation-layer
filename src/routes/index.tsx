import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth/sign-in-page";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Clarity IQ — ONELIFE Marketing Performance Hub" },
      { name: "description", content: "Private business intelligence and marketing performance reporting, connecting Google Analytics, Google Search Console and Google Ads for authorized users." },
      { property: "og:title", content: "Clarity IQ — ONELIFE Marketing Performance Hub" },
      { property: "og:description", content: "Private business intelligence and marketing performance reporting, connecting Google Analytics, Google Search Console and Google Ads for authorized users." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://clarityiq.life/" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://clarityiq.life/" }],
  }),
  component: AuthPage,
});
