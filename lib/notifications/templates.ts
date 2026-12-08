const allowedTokens = new Set(["student_name", "register_no", "book_title", "due_date", "fine_amount", "days_overdue", "library_name", "receipt_no"]);

export function renderTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (token, name: string) => {
    if (!allowedTokens.has(name) || !(name in values)) return token;
    return escapeHtml(values[name]);
  });
}

export function findUnknownPlaceholders(template: string): string[] {
  return [...new Set([...template.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((match) => match[1]))].filter((name) => !allowedTokens.has(name));
}

export function htmlToText(html: string): string {
  return html.replace(/<\/(p|div|li|h[1-6])\s*>/gi, "\n").replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}
