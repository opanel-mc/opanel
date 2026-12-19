"use client";

import { useEffect, useLayoutEffect } from "react";
import { getSettings } from "@/lib/settings";
import { doAutoUpdateCheck } from "@/lib/update";

export function BrowserInit() {
  useLayoutEffect(() => {
    // Noto Sans CJK selects regional glyphs based on the document language.
    document.documentElement.lang = getSettings("system.language");
  }, []);

  useEffect(() => {
    doAutoUpdateCheck();
  }, []);

  return <></>;
}
