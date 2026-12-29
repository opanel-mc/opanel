import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import { SWRConfig } from "swr";
import { swrConfig } from "@/lib/swr";

export function renderWithSWR(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => <SWRConfig value={swrConfig}>{children}</SWRConfig>
  });
}
