import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { checkAuthStatus } from "@/lib/api";

export function useCheckAuth(success?: () => void, done?: () => void, unavailable?: () => void) {
  const { push } = useRouter();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    checkAuthStatus().then((status) => {
      if(!active) return;
      if(status === "unauthorized" && window.location.pathname !== "/login" && window.location.pathname !== "/login/") {
        push("/login");
      } else if(status === "authenticated") {
        success?.();
      } else if(status === "unavailable") {
        unavailable?.();
      }
      done?.();
    });
    return () => { active = false; };
  // oxlint-disable-next-line react/exhaustive-deps
  }, [attempt]);

  return () => setAttempt((value) => value + 1);
}
