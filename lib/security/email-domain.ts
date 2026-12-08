export function configuredEmailDomain() {
  const domain = process.env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase().replace(/^@/, "");
  return domain || null;
}

export function emailMatchesDomain(email: string, domain: string | null) {
  if (!domain) return true;
  const normalized = email.trim().toLowerCase();
  const separator = normalized.lastIndexOf("@");
  return separator > 0 && normalized.slice(separator + 1) === domain;
}
