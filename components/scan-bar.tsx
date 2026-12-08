"use client";

import { useState } from "react";
import { ScanLine } from "lucide-react";
import { LookupInput } from "@/components/lookup-input";

/** Starts an issue (from a member) or a return (from a copy) straight from the dashboard. */
export function ScanBar() {
  const [code, setCode] = useState("");
  return (
    <form action="/admin/issue-return" className="card relative z-10 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <label htmlFor="scan-code" className="sr-only">Scan book barcode or type member register number</label>
      <div className="relative flex-1">
        <ScanLine aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 z-10 size-5 -translate-y-1/2 text-ink-2" />
        <LookupInput id="scan-code" name="code" types={["member", "copy"]} value={code} onValueChange={setCode} required placeholder="Scan book barcode or type member register number" className="field !min-h-12 !pl-12 text-[0.9375rem]" />
      </div>
      <div className="flex gap-3">
        <button name="mode" value="issue" className="btn btn-primary !min-h-12 flex-1 px-8 sm:flex-none">Issue</button>
        <button name="mode" value="return" className="btn btn-secondary !min-h-12 flex-1 px-8 sm:flex-none">Return</button>
      </div>
    </form>
  );
}
