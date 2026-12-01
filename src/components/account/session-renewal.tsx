"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export function SessionRenewal() {
  const pathname = usePathname();
  const lastCheck = useRef(-Infinity);

  useEffect(() => {
    async function refresh() {
      const now = performance.now();
      if (document.visibilityState !== "visible" || now - lastCheck.current < 60_000) return;
      lastCheck.current = now;
      try {
        await fetch("/api/auth/get-session", { cache: "no-store" });
      } catch {
        // A later navigation or focus can retry after a connection failure.
      }
    }

    void refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [pathname]);

  return null;
}
