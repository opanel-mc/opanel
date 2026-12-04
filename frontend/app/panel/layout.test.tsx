import { useContext, useState, type ComponentType, type ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import RootIndex from "@/app/page";
import PanelIndex from "@/app/panel/page";
import { emitter } from "@/lib/emitter";
import { ExtensionsContext, VersionContext } from "@/contexts/api-context";
import PanelLayout from "./layout";

const {
  axiosPostMock,
  axiosRequestMock,
  axiosIsAxiosErrorMock,
  replaceMock,
  setRouteMock
} = vi.hoisted(() => ({
  axiosPostMock: vi.fn(),
  axiosRequestMock: vi.fn(),
  axiosIsAxiosErrorMock: vi.fn((error: unknown) => typeof error === "object" && error !== null && "isAxiosError" in error),
  replaceMock: vi.fn(),
  setRouteMock: vi.fn()
}));

vi.mock("axios", () => ({
  default: {
    post: axiosPostMock,
    request: axiosRequestMock,
    isAxiosError: axiosIsAxiosErrorMock
  },
  isAxiosError: axiosIsAxiosErrorMock
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: (path: string) => {
      replaceMock(path);
      setRouteMock(path);
    }
  })
}));

vi.mock("@/components/app-sidebar", () => ({
  AppSidebar: () => null
}));

vi.mock("@/components/bulletin", () => ({
  Bulletin: () => null
}));

vi.mock("@/components/ui/sidebar", () => ({
  SidebarProvider: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SidebarInset: ({ children }: { children: ReactNode }) => <main>{children}</main>
}));

vi.mock("@/hooks/use-keydown", () => ({
  useKeydown: () => {}
}));

vi.mock("@/lib/settings", () => ({
  changeSettings: vi.fn(),
  getSettings: () => true
}));

function DashboardProbe() {
  const version = useContext(VersionContext);
  const extensionPages = useContext(ExtensionsContext);

  return (
    <div data-testid="dashboard-probe">
      <output data-testid="dashboard-version">{version?.version}</output>
      <output data-testid="dashboard-extension-pages">
        {extensionPages.map(({ name, url }) => `${name}:${url}`).join(",")}
      </output>
    </div>
  );
}

function PanelRouteHarness({
  entry: Entry,
  startsInsidePanelLayout
}: {
  entry: ComponentType,
  startsInsidePanelLayout: boolean
}) {
  const [route, setRoute] = useState(startsInsidePanelLayout ? "/panel" : "/");
  setRouteMock.mockImplementation(setRoute);

  if(startsInsidePanelLayout) {
    return (
      <PanelLayout>
        {route === "/panel" ? <Entry /> : <DashboardProbe />}
      </PanelLayout>
    );
  }

  return route === "/" ? <Entry /> : (
    <PanelLayout>
      <DashboardProbe />
    </PanelLayout>
  );
}

describe("PanelLayout auth retry", () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    axiosPostMock.mockReset();
    axiosRequestMock.mockReset();
    axiosIsAxiosErrorMock.mockClear();
    replaceMock.mockReset();
    setRouteMock.mockReset();
    axiosPostMock
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 503 } })
      .mockResolvedValueOnce({ data: { code: 0, error: "" } });
    axiosRequestMock.mockImplementation(({ url }: { url: string }) => {
      if(url === "/api/version") {
        return Promise.resolve({
          data: {
            code: 0,
            error: "",
            serverType: "Paper",
            version: "1.21",
            map: false,
            mcdr: false,
            monitorHistoryEnabled: true,
            codeOfConduct: false
          }
        });
      }
      if(url === "/api/extension-res") {
        return Promise.resolve({
          data: {
            code: 0,
            error: "",
            pages: [{ name: "Example extension", url: "/panel/ext/example" }]
          }
        });
      }
      throw new Error(`Unexpected GET request: ${url}`);
    });
  });

  it.each([
    ["root index", RootIndex, false],
    ["panel index", PanelIndex, true]
  ])("redirects from the %s and retries a single failed auth request", async (_name, Entry, startsInsidePanelLayout) => {
    const user = userEvent.setup();
    const emit = vi.spyOn(emitter, "emit");
    render(<PanelRouteHarness entry={Entry} startsInsidePanelLayout={startsInsidePanelLayout} />);

    expect(await screen.findByRole("button", { name: "[common.retry]" })).toBeInTheDocument();
    expect(emit).toHaveBeenCalledWith("loading-done");
    emit.mockRestore();
    expect(replaceMock).toHaveBeenCalledTimes(startsInsidePanelLayout ? 0 : 1);
    if(!startsInsidePanelLayout) expect(replaceMock).toHaveBeenCalledWith("/panel/dashboard");
    expect(screen.queryByTestId("dashboard-probe")).not.toBeInTheDocument();
    expect(axiosPostMock).toHaveBeenCalledTimes(1);
    expect(axiosPostMock).toHaveBeenNthCalledWith(
      1,
      "/api/auth/check",
      undefined,
      { withCredentials: true, timeout: 5000 }
    );
    expect(axiosRequestMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "[common.retry]" }));

    expect(await screen.findByTestId("dashboard-probe")).toBeInTheDocument();
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith("/panel/dashboard");
    await waitFor(() => {
      expect(screen.getByTestId("dashboard-version")).toHaveTextContent("1.21.0");
      expect(screen.getByTestId("dashboard-extension-pages")).toHaveTextContent(
        "Example extension:/panel/ext/example"
      );
    });
    expect(axiosPostMock).toHaveBeenCalledTimes(2);
    expect(axiosPostMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/check",
      undefined,
      { withCredentials: true, timeout: 5000 }
    );
    expect(axiosRequestMock).toHaveBeenCalledTimes(2);
    expect(axiosRequestMock.mock.calls.map(([config]) => config.url)).toEqual([
      "/api/version",
      "/api/extension-res"
    ]);
  });
});
