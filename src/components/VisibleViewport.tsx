"use client";

import { useEffect } from "react";

// Safari can resize or pan the visible area for the keyboard without resizing
// the layout viewport. Publish that area for chat and fixed dialogs.
export default function VisibleViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const style = document.documentElement.style;
    const reset = () => {
      style.removeProperty("--visible-height");
      style.removeProperty("--visible-top");
    };
    const update = () => {
      if (viewport.scale !== 1) {
        reset();
        return;
      }
      style.setProperty("--visible-height", `${viewport.height}px`);
      style.setProperty("--visible-top", `${Math.max(0, viewport.offsetTop)}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      reset();
    };
  }, []);

  return null;
}
