"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export function InterfaceAppearance() {
  const pathname = usePathname();
  useEffect(() => {
    document.body.dataset.interface = pathname.startsWith("/f/") ? "form" : "workspace";

    // Public form themes keep their own motion and appearance settings.
    if (pathname.startsWith("/f/")) {
      return () => {
        delete document.body.dataset.interface;
      };
    }
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const page = document.querySelector<HTMLElement>("[data-motion-page]");
    const entrance =
      !reducedMotion.matches && page?.animate
        ? page.animate(
            [
              { opacity: 0.65, transform: "translateY(8px)" },
              { opacity: 1, transform: "translateY(0)" },
            ],
            { duration: 280, easing: "cubic-bezier(.22,1,.36,1)" },
          )
        : undefined;
    if (reducedMotion.matches || !("IntersectionObserver" in window)) {
      return () => {
        entrance?.cancel();
        delete document.body.dataset.interface;
      };
    }

    const seen = new WeakSet<Element>();
    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.motionState = "visible";
          reveal.unobserve(entry.target);
        }
      },
      { threshold: 0.06, rootMargin: "0px 0px -18px 0px" },
    );
    const register = (element: Element) => {
      if (seen.has(element) || !(element instanceof HTMLElement)) return;
      seen.add(element);
      if (element.dataset.motionState === "visible") return;
      if (element.getBoundingClientRect().top < window.innerHeight - 18) {
        element.dataset.motionState = "visible";
      } else {
        element.dataset.motionState = "pending";
        reveal.observe(element);
      }
    };
    document.querySelectorAll("[data-motion-reveal]").forEach(register);
    // Cards loaded by a query get the same entrance without polling the DOM.
    const additions = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches("[data-motion-reveal]")) register(node);
          node.querySelectorAll("[data-motion-reveal]").forEach(register);
        }
    });
    additions.observe(document.body, { childList: true, subtree: true });
    return () => {
      entrance?.cancel();
      reveal.disconnect();
      additions.disconnect();
      // Never leave a pending reveal hidden after a route change or hot refresh.
      document.querySelectorAll<HTMLElement>('[data-motion-state="pending"]').forEach((element) => {
        delete element.dataset.motionState;
      });
      delete document.body.dataset.interface;
    };
  }, [pathname]);
  return null;
}
