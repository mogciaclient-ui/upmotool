/** Optional provider-side module. NOT imported by or deployed into existing kagimo. */
export function optionalUpmoClient(env: Record<string, string | undefined>) {
  if (env.UPMO_OIDC_ENABLED !== "1") return null;
  const callback = env.UPMO_REDIRECT_URI;
  if (!callback) throw new Error("UPMO_REDIRECT_URI is required");
  const url = new URL(callback);
  if (
    url.protocol !== "https:" ||
    url.pathname !== "/api/auth/callback" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw new Error("Exact HTTPS upmo callback is required");
  return {
    client_id: "upmo",
    redirect_uris: [url.href],
    response_types: ["code"],
    grant_types: ["authorization_code"],
    token_endpoint_auth_method: "none",
    application_type: "web",
  };
}
/** Provider owner must implement this against upmo-specific product access. */
export type UpmoAccess = {
  subject: string;
  email: string;
  emailVerified: boolean;
  enabled: boolean;
};
export function upmoClaims(access: UpmoAccess) {
  if (
    !access.enabled ||
    !access.emailVerified ||
    !access.subject ||
    !access.email
  )
    throw new Error("upmo access is not active");
  return { sub: access.subject, email: access.email, email_verified: true };
}
