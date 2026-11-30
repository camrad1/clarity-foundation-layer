import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/about")({
  beforeLoad: ({ location }) => {
    // Preserve old email-link fallback parameters without duplicating content.
    throw redirect({ href: `/${location.searchStr}${location.hash ? `#${location.hash}` : ""}`, statusCode: 301 });
  },
});
