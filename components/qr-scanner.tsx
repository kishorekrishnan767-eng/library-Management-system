"use client";

import { useEffect, useId, useState } from "react";

export function QrScanner({ onScan }: { onScan: (value: string) => void }) {
  const generatedId = useId().replaceAll(":", "");
  const elementId = `qr-reader-${generatedId}`;
  const [active, setActive] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!active) return;
    let scanner: import("html5-qrcode").Html5Qrcode | null = null;
    let disposed = false;
    void import("html5-qrcode").then(async ({ Html5Qrcode }) => {
      if (disposed) return;
      scanner = new Html5Qrcode(elementId);
      try {
        await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 220, height: 220 } }, (decodedText) => {
          onScan(decodedText.trim());
          setActive(false);
        }, () => undefined);
      } catch {
        setError("Could not start the camera. Check browser permission or use a USB scanner.");
        setActive(false);
      }
    });
    return () => {
      disposed = true;
      if (scanner?.isScanning) void scanner.stop().catch(() => undefined);
    };
  }, [active, elementId, onScan]);

  return <div className="space-y-3">
    <button type="button" className="btn btn-secondary" onClick={() => { setError(""); setActive((value) => !value); }}>
      
      {active ? "Close camera" : "Scan with camera"}
    </button>
    <div id={elementId} className={active ? "max-w-sm overflow-hidden rounded-md border border-line" : "hidden"} />
    {error ? <p role="alert" className="text-xs text-red-700">{error}</p> : null}
  </div>;
}
