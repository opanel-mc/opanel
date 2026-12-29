import { useEffect } from "react";
import { emitter } from "@/lib/emitter";

export function useLoadingDone(ready = true) {
  useEffect(() => {
    if(ready) emitter.emit("loading-done");
  }, [ready]);
}
