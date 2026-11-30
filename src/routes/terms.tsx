import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/legal-page";

const URL = "https://clarityiq.life/terms";
const DESC = "Terms governing authorized use of Clarity IQ, ONELIFE Senior Living's private internal performance intelligence platform.";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — Clarity IQ" },
      { name: "description", content: DESC },
      { property: "og:title", content: "Terms of Service — Clarity IQ" },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "article" },
      { property: "og:url", content: URL },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: URL }],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="November 30, 2026">
      <p>
        These terms govern use of Clarity IQ (clarityiq.life), a private internal business intelligence platform operated by
        ONELIFE Senior Living ("ONELIFE"). By signing in, you agree to them.
      </p>

      <h2>Eligibility and accounts</h2>
      <ul>
        <li>Clarity IQ is available only to people invited by a Clarity IQ administrator. There is no public registration.</li>
        <li>You are responsible for keeping your credentials confidential and for activity under your account.</li>
        <li>Administrators may change roles, community access, or deactivate accounts at any time.</li>
      </ul>

      <h2>Acceptable use</h2>
      <ul>
        <li>Use Clarity IQ only for ONELIFE business purposes and within the access you have been granted.</li>
        <li>Do not attempt to access data, communities or settings you are not authorized for, or to circumvent security controls.</li>
        <li>Treat all reports and data, including prospect and resident information, as confidential ONELIFE information.</li>
      </ul>

      <h2>Connected services</h2>
      <p>
        Authorized administrators may connect Google Search Console, Google Analytics 4, Google Ads and other business
        systems. Clarity IQ accesses these services read-only for reporting. Use of Google data is governed by our{" "}
        <a href="/privacy">Privacy Policy</a>, including its Google API Limited Use disclosures, and by Google's own terms. Some reports include AI-written summaries of
        figures already in the app; treat them as aids, not as official figures. You can ask for your account or Google data to
        be deleted using the contact below.
      </p>

      <h2>Data and availability</h2>
      <p>
        Reports reflect data from connected sources and may be delayed, incomplete or revised by those sources. Clarity IQ is
        provided "as is" for internal use, without warranties of uninterrupted availability or accuracy. ONELIFE may modify or
        discontinue features at any time.
      </p>

      <h2>Changes and contact</h2>
      <p>
        We may update these terms and will revise the date above when we do. Questions:{" "}
        <a href="mailto:cam@onelifeseniorliving.com">cam@onelifeseniorliving.com</a>.
      </p>
    </LegalPage>
  );
}
