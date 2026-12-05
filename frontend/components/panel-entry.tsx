"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function PanelEntry() {
  const { replace } = useRouter();
  useEffect(() => {
    replace("/panel/dashboard");
  }, [replace]);
  return null;
}
