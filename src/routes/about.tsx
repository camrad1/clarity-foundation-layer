import { createFileRoute } from "@tanstack/react-router";
import { AboutPage } from "@/components/about/about-page";

const URL = "https://clarityiq.life/about";
const TITLE = "About Clarity IQ | Senior Living Business Intelligence";
const DESC =
  "Discover Clarity IQ, a centralized business intelligence platform designed to connect marketing, sales, occupancy and operational performance for senior living operators.";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { property: "og:url", content: URL },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: URL }],
  }),
  component: AboutPage,
});
