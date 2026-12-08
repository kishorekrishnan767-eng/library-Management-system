"use client";

import { Eye, EyeOff } from "lucide-react";
import { useActionState, useState } from "react";
import { Alert } from "@/components/ui";
import { loginAction, type LoginState } from "./actions";

const initialState: LoginState = {};

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, initialState);
  const [show, setShow] = useState(false);

  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="email" className="label">SRM email</label>
        <input key={state.email} id="email" name="email" type="email" defaultValue={state.email} autoComplete="username" required className="field" placeholder="you@srmist.edu.in" />
      </div>
      <div>
        <label htmlFor="password" className="label">Password</label>
        <div className="relative">
          <input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required className="field !pr-11" />
          <button type="button" onClick={() => setShow((value) => !value)} aria-label={show ? "Hide characters" : "Show characters"} className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted hover:bg-surface-3 hover:text-ink">
            {show ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
          </button>
        </div>
      </div>
      {state.error ? <Alert tone="error" role="alert">{state.error}</Alert> : null}
      <button type="submit" disabled={pending} className="btn btn-primary w-full">{pending ? "Please wait…" : "Sign in"}</button>
    </form>
  );
}
