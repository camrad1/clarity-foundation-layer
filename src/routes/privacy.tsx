import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/legal-page";

const URL = "https://clarityiq.life/privacy";
const DESC = "How Clarity IQ, ONELIFE Senior Living's internal performance platform, collects, uses, stores and protects data, including Google API data.";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Clarity IQ" },
      { name: "description", content: DESC },
      { property: "og:title", content: "Privacy Policy — Clarity IQ" },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "article" },
      { property: "og:url", content: URL },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: URL }],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="November 30, 2026">
      <p>
        Clarity IQ (clarityiq.life, also shown as the ONELIFE Marketing Performance Hub) is a private, internal business
        intelligence platform operated by ONELIFE Senior Living ("ONELIFE", "we"). It is available only to employees and
        authorized partners who have been invited by an administrator. There is no public registration.
      </p>

      <h2>Information we collect</h2>
      <ul>
        <li><strong>Account information:</strong> name, work email address, role, assigned communities, active status and last sign-in time. Passwords are handled by our authentication provider and are never stored in Clarity IQ's application database.</li>
        <li><strong>Google account data:</strong> when an administrator connects a Google account, we receive that account's email address (via the <code>openid</code> and <code>email</code> scopes) and OAuth access and refresh tokens.</li>
        <li><strong>Google API data:</strong> reporting data from Google Search Console (search queries, pages, clicks, impressions, positions), Google Analytics 4 (sessions, users, traffic sources, landing pages, engagement, devices) and Google Ads (account, campaign, conversion-action and device performance such as impressions, clicks, cost and conversions).</li>
        <li><strong>Business system data:</strong> sales, occupancy and lead data imported from ONELIFE's CRM (WelcomeHome) and chat platform (Further), which may include prospect contact details and activity records.</li>
        <li><strong>Usage data:</strong> see "Site analytics and cookies" below.</li>
      </ul>

      <h2>How we use information</h2>
      <p>
        Data is used solely to provide Clarity IQ's internal reporting: dashboards, trends, forecasts and marketing performance
        analysis for ONELIFE communities, and to secure and operate the service. We do not sell data, use it for advertising,
        or build profiles of individuals.
      </p>

      <h2>Google permissions and what Clarity IQ does with them</h2>
      <p>
        Some Google permissions allow broader access than Clarity IQ uses. Clarity IQ performs only the operations below and
        never creates, changes or deletes anything in your Google accounts.
      </p>
      <ul>
        <li><strong>Google sign-in details</strong> (<code>openid</code>, <code>email</code>): used only to show which Google account is connected.</li>
        <li><strong>Google Search Console</strong> (<code>webmasters.readonly</code>): read-only. Lists properties and reads search performance reports.</li>
        <li><strong>Google Analytics 4</strong> (<code>analytics.readonly</code>): read-only. Lists properties and reads traffic and engagement reports.</li>
        <li><strong>Google Ads</strong> (<code>adwords</code>): Google offers no read-only version of this permission, so it technically allows changes to ad accounts. Clarity IQ only runs reporting queries; it never creates, edits, pauses or deletes campaigns, budgets, ads or other account settings.</li>
      </ul>
      <p>Clarity IQ does not currently connect to Google Business Profile or request its permissions.</p>

      <h2>AI features</h2>
      <p>
        Some reports offer short plain-English summaries of Search Console findings. To create them, Clarity IQ sends
        aggregate figures already computed in the app (no personal information) to an AI model run through Lovable's AI
        service, which uses Google Gemini models. The summaries are shown to the signed-in user. Google user data is not
        used to train generalized AI or machine-learning models.
      </p>

      <h2>Google API Services User Data Policy and Limited Use</h2>
      <p>
        Clarity IQ's use and transfer of information received from Google APIs to any other app will adhere to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements. Specifically:
      </p>
      <ul>
        <li>Google user data is used only to provide and improve Clarity IQ's user-facing reporting features described above.</li>
        <li>We do not transfer Google user data to third parties except as necessary to provide these features (our hosting, database and AI providers), to comply with applicable law, or as part of a merger, acquisition or sale of assets with notice to users.</li>
        <li>We do not use Google user data for serving advertisements, including retargeting, personalized or interest-based advertising.</li>
        <li>We do not sell Google user data, and humans do not read it except with consent, for security purposes, to comply with law, or when aggregated and anonymized for internal operations.</li>
        <li>Google user data is not used to develop, improve or train generalized AI or machine-learning models.</li>
      </ul>

      <h2>Storage and security</h2>
      <ul>
        <li>Data is stored in our managed cloud database and transmitted over encrypted (HTTPS) connections.</li>
        <li>Google OAuth tokens and other integration credentials are kept server-side in tables that are not accessible to application users or browsers.</li>
        <li>Access is role-based and enforced at the database level; users only see the communities they are authorized for.</li>
        <li>Accounts can be deactivated by an administrator, which immediately blocks access.</li>
      </ul>

      <h2>Sharing</h2>
      <p>
        We share data only with service providers that host and operate Clarity IQ (cloud hosting, database and email
        delivery) and only to run the service. Data is visible only to authorized ONELIFE users according to their role.
      </p>

      <h2>Retention and deletion</h2>
      <ul>
        <li>Reporting data is retained while it is needed for ONELIFE's historical business reporting, and in line with the terms of each Google API. Data from Google is deleted when it is no longer needed for that purpose or when deletion is requested.</li>
        <li>An administrator can disconnect a Google integration at any time; this revokes the stored tokens with Google and stops further syncing. You can also revoke access from your Google account at <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>.</li>
        <li>To request deletion of your account or of data obtained from Google APIs, contact <a href="mailto:cam@onelifeseniorliving.com">cam@onelifeseniorliving.com</a>.</li>
      </ul>

      <h2>Site analytics and cookies</h2>
      <p>
        Our hosting provider sets one strictly necessary cookie. It makes sure every page you load comes from the same
        version of the site. It holds no information about you and expires within 7 days. Signing in stores a session token
        in your browser so you stay signed in.
      </p>
      <p>
        We use Lovable's visitor analytics, which uses no cookies, stores nothing on your device, doesn't keep IP addresses and
        doesn't identify visitors. It records pages visited, where visitors came from, country, browser, operating system and
        device type, time on page, page speed, errors and clicks. Detailed data is kept for 90 days and daily summaries for a
        year. We record clicks and other actions for every visitor, unless your browser sends a Global Privacy Control signal.
        We count basic visit statistics for every visitor: pages visited, time on page, page speed and errors. This uses no
        cookies and doesn't identify you. Lovable collects this data for us.{" "}
        <a href="https://lovable.dev/privacy" target="_blank" rel="noreferrer">Lovable's privacy policy</a> explains how it handles it.
      </p>

      <h2>Changes and contact</h2>
      <p>
        We may update this policy and will revise the date above when we do. Questions:{" "}
        <a href="mailto:cam@onelifeseniorliving.com">cam@onelifeseniorliving.com</a>.
      </p>
    </LegalPage>
  );
}
