"use client";

import dynamic from "next/dynamic";
import { Component, type ReactNode } from "react";

const BookScene = dynamic(() => import("@/components/book-scene"), { ssr: false });

/** The 3D scene is decoration: if WebGL is unavailable it is simply left out. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function Books3D({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={className}>
      <SceneBoundary><BookScene /></SceneBoundary>
    </div>
  );
}
