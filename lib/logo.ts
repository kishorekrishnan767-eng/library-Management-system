import "server-only";
import { existsSync } from "node:fs";
import { join } from "node:path";

/** The SRM logo is public/images/srm.png (or an srm-logo.* file placed there). */
export function institutionLogo(): string | null {
  const candidates = ["srm.png", "srm-logo.svg", "srm-logo.png", "srm-logo.webp", "srm-logo.jpg"];
  const found = candidates.find((name) => existsSync(join(process.cwd(), "public", "images", name)));
  return found ? `/images/${found}` : null;
}
