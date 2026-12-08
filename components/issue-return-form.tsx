"use client";

import { AnimatePresence, motion } from "motion/react";
import { useActionState, useCallback, useState, type ReactNode } from "react";
import { formatDate, formatINR } from "@/lib/dates";
import { confirmIssueAction, confirmRenewAction, confirmReturnAction, previewIssueReturnAction, type IssuePreview, type Mode } from "@/app/admin/issue-return/actions";
import { LookupInput } from "@/components/lookup-input";
import { QrScanner } from "@/components/qr-scanner";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";

const modes: [Mode, string][] = [["issue", "Issue a book"], ["return", "Return a book"], ["renew", "Renew a loan"]];
const confirmActions = { issue: confirmIssueAction, return: confirmReturnAction, renew: confirmRenewAction };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-4 px-5 py-2.5"><dt className="text-muted">{label}</dt><dd className="text-ink">{children}</dd></div>;
}

export function IssueReturnForm({ initialMode = "issue", initialRegister = "", initialAccession = "" }: { initialMode?: Mode; initialRegister?: string; initialAccession?: string }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [condition, setCondition] = useState<"ok" | "damaged" | "lost">("ok");
  const [accession, setAccession] = useState(initialAccession);
  const [register, setRegister] = useState(initialRegister);
  const [state, previewAction, pending] = useActionState<IssuePreview | null, FormData>(previewIssueReturnAction, null);
  const acceptScan = useCallback((value: string) => setAccession(value), []);
  // A preview is only shown while the inputs still match what was checked.
  const signature = JSON.stringify({ mode, register: mode === "issue" ? register.trim().toUpperCase() : "", accession: accession.trim().toUpperCase(), condition: mode === "return" ? condition : "ok" });
  const preview = state?.inputSignature === signature ? state : null;

  return <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
    <div className="space-y-6">
      <form action={previewAction} className="card">
        <div className="card-header"><h2 className="card-title">Transaction</h2></div>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2"><label htmlFor="mode" className="label">Action</label><select id="mode" name="mode" value={mode} onChange={(event) => setMode(event.target.value as Mode)} className="field sm:max-w-xs">{modes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          {mode === "issue" ? <div><label htmlFor="register_no" className="label">Member register number</label><LookupInput id="register_no" name="register_no" types={["member"]} value={register} onValueChange={setRegister} required className="field mono" placeholder="Scan or type register number" /></div> : null}
          <div><label htmlFor="accession_no" className="label">Book accession / QR number</label><LookupInput id="accession_no" name="accession_no" types={["copy"]} value={accession} onValueChange={setAccession} required className="field mono" placeholder="Scan or type accession number" /></div>
          {mode === "return" ? <div><label htmlFor="condition" className="label">Returned condition</label><select id="condition" name="condition" value={condition} onChange={(event) => setCondition(event.target.value as typeof condition)} className="field"><option value="ok">Good</option><option value="damaged">Damaged</option><option value="lost">Lost / not returned</option></select></div> : <input type="hidden" name="condition" value="ok" />}
        </div>
        {preview?.error || preview?.errors?.length ? (
          <div className="px-5 pb-5">
            {preview.error ? <Alert tone="error" role="alert">{preview.error}</Alert> : (
              <div role="alert" className="alert alert-warning">
                <div><p className="font-medium">Cannot issue this book</p><ul className="mt-1 list-disc pl-5">{preview.errors!.map((message) => <li key={message}>{message}</li>)}</ul></div>
              </div>
            )}
          </div>
        ) : null}
        <div className="card-footer !justify-start"><button disabled={pending} className="btn btn-primary">{pending ? "Checking…" : "Check and continue"}</button></div>
      </form>

      <AnimatePresence mode="wait">
        {preview?.eligible ? (
          <motion.section key={preview.inputSignature} initial={{ opacity: 0, y: 24, rotateX: -12 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ type: "spring", stiffness: 260, damping: 26 }} style={{ transformPerspective: 900 }} className="card !border-emerald-300">
            <div className="card-header"><h2 className="card-title">Ready to confirm {preview.mode === "renew" ? "renewal" : preview.mode}</h2></div>
            <dl className="divide-y divide-line text-sm">
              <Row label="Book"><span className="font-medium">{preview.bookTitle}</span></Row>
              <Row label="Member">{preview.memberName}{preview.registerNo ? ` · ${preview.registerNo}` : ""}</Row>
              <Row label="Copy"><span className="mono">{preview.accessionNo}</span></Row>
              {preview.mode === "issue" ? <Row label="Due date"><span className="font-medium">{preview.dueDate ? formatDate(preview.dueDate) : "—"}</span></Row> : null}
              {preview.mode === "renew" ? <><Row label="Current due date">{preview.dueDate ? formatDate(preview.dueDate) : "—"}</Row><Row label="New due date"><span className="font-medium">{preview.newDueDate ? formatDate(preview.newDueDate) : "—"}</span></Row></> : null}
              {preview.mode === "return" ? <>
                <Row label="Loan due">{preview.dueDate ? formatDate(preview.dueDate) : "—"}</Row>
                <Row label="Overdue fine">{formatINR(preview.overdueFine ?? 0)}</Row>
                {preview.conditionFine ? <Row label={preview.condition === "lost" ? "Replacement charge" : "Damage charge"}>{formatINR(preview.conditionFine)}</Row> : null}
                <Row label="Total to collect"><span className="font-medium">{formatINR(preview.fineAmount ?? 0)}</span></Row>
              </> : null}
            </dl>
            <form action={confirmActions[preview.mode]} className="card-footer !justify-start">
              <input type="hidden" name="userId" value={preview.userId ?? ""} /><input type="hidden" name="copyId" value={preview.copyId ?? ""} /><input type="hidden" name="loanId" value={preview.loanId ?? ""} /><input type="hidden" name="condition" value={preview.condition ?? "ok"} />
              <SubmitButton>Confirm {preview.mode === "renew" ? "renewal" : preview.mode}</SubmitButton>
            </form>
          </motion.section>
        ) : null}
      </AnimatePresence>
    </div>

    <aside className="card h-fit">
      <div className="card-header"><h2 className="card-title">Scan a QR code</h2></div>
      <div className="p-5">
        <p className="mb-4 text-sm text-muted">The scanner reads the accession number stored in the code. A USB barcode scanner can type into the accession field.</p>
        <QrScanner onScan={acceptScan} />
      </div>
    </aside>
  </div>;
}
