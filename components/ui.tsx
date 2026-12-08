import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle, type LucideIcon } from "lucide-react";

type Tone = "success" | "error" | "warning" | "info";

const alertIcons: Record<Tone, LucideIcon> = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

/**
 * Inline message. Pass role="status" for confirmations and role="alert" for
 * errors so assistive technology (and the e2e tests) announce them.
 */
export function Alert({ tone, role, title, children, className = "" }: { tone: Tone; role?: "status" | "alert"; title?: string; children: ReactNode; className?: string }) {
  const Icon = alertIcons[tone];
  return (
    <div role={role} className={`alert alert-${tone} ${className}`}>
      <Icon aria-hidden="true" />
      <div className="min-w-0">
        {title ? <p className="font-medium">{title}</p> : null}
        <div className={title ? "mt-0.5" : ""}>{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({ title, description, action, headingLevel = 2 }: { icon?: LucideIcon; title: string; description?: string; action?: ReactNode; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className="empty-state">
      <Heading className="text-sm font-medium text-ink">{title}</Heading>
      {description ? <p className="mx-auto mt-1 max-w-md text-sm text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

const statusTones: Record<string, string> = {
  active: "success",
  available: "success",
  paid: "success",
  approved: "success",
  ready: "success",
  returned: "neutral",
  ordered: "info",
  issued: "info",
  waiting: "info",
  pending: "warning",
  unpaid: "warning",
  reserved: "warning",
  on_hold: "warning",
  damaged: "warning",
  graduated: "neutral",
  waived: "neutral",
  archived: "neutral",
  withdrawn: "neutral",
  blocked: "danger",
  rejected: "danger",
  lost: "danger",
  overdue: "danger",
  expired: "neutral",
  cancelled: "neutral",
};

function sentenceCase(value: string) {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function StatusBadge({ status, label, tone }: { status: string; label?: string; tone?: "success" | "warning" | "danger" | "info" | "neutral" }) {
  const resolved = tone ?? statusTones[status] ?? "neutral";
  return <span className={`badge badge-${resolved}`}>{label ?? sentenceCase(status)}</span>;
}

export function SectionHeader({ title, description, actions, as = "h2" }: { title: string; description?: string; actions?: ReactNode; as?: "h2" | "h3" }) {
  const Heading = as;
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div>
        <Heading className="text-base font-semibold text-ink">{title}</Heading>
        {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}
