"use client";

import { LoaderCircle } from "lucide-react";
import { useState, type ButtonHTMLAttributes } from "react";
import { useFormStatus } from "react-dom";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** When set, the first click asks for confirmation and the second submits. */
  confirm?: string;
};

/** A submit button that shows progress and blocks double submissions. */
export function SubmitButton({ children, confirm, className = "btn btn-primary", onClick, onBlur, disabled, ...button }: Props) {
  const { pending } = useFormStatus();
  const [armed, setArmed] = useState(false);
  return (
    <button
      {...button}
      type="submit"
      disabled={disabled || pending}
      className={`${className} ${armed ? "!border-red-700 !bg-red-700 !text-white" : ""}`}
      onClick={(event) => {
        if (confirm && !armed) {
          event.preventDefault();
          setArmed(true);
        }
        onClick?.(event);
      }}
      onBlur={(event) => { setArmed(false); onBlur?.(event); }}
    >
      {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
      {armed ? confirm : children}
    </button>
  );
}
