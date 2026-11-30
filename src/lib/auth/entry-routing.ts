/** Preserve email-link parameters when an auth email lands on a public entry. */
export function emailLinkDestination(search: string, hash: string): string | null {
  const fragment = hash.replace(/^#/, "");
  const type = new URLSearchParams(fragment).get("type") ?? new URLSearchParams(search).get("type");
  const suffix = `${search}#${fragment}`;
  if (type === "invite" || type === "signup") return `/accept-invite${suffix}`;
  if (type === "recovery") return `/reset-password${suffix}`;
  if (type === "magiclink") return `/auth/callback${suffix}`;
  return null;
}