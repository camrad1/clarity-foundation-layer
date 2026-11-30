import { createFileRoute } from "@tanstack/react-router";
import { AboutPage } from "@/components/about/about-page";

const TITLE = "Clarity IQ | Senior Living Business Intelligence";
const DESC = "Clarity IQ is a business intelligence and decision-making platform built specifically for senior living operators, connecting marketing, sales, occupancy, operations and financial performance.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://clarityiq.life/" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://clarityiq.life/" }],
  }),
  component: AboutPage,
});
