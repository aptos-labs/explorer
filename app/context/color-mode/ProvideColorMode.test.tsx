// @vitest-environment jsdom
import {useTheme} from "@mui/material/styles";
import {act, cleanup, render, screen} from "@testing-library/react";
import Cookies from "js-cookie";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {ColorModeHydrationGate, ProvideColorMode} from "./ProvideColorMode";

function ModeProbe() {
  const theme = useTheme();
  return <div data-testid="mode">{theme.palette.mode}</div>;
}

describe("ProvideColorMode (FEAT-THEME-001)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Cookies.remove("color_scheme");
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    Cookies.remove("color_scheme");
    vi.useRealTimers();
  });

  it("waits for ColorModeHydrationGate before switching from SSR dark default to saved light mode", () => {
    Cookies.set("color_scheme", "light");

    const {rerender} = render(
      <ProvideColorMode waitForContentHydration>
        <ModeProbe />
      </ProvideColorMode>,
    );

    // Before the lazy Outlet / gate hydrates, mode stays on the SSR default ("dark")
    // so React 19 does not hit a hydration className mismatch.
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(screen.getByTestId("mode").textContent).toBe("dark");

    // Once the gate mounts inside the Outlet Suspense boundary, light mode activates.
    rerender(
      <ProvideColorMode waitForContentHydration>
        <ModeProbe />
        <ColorModeHydrationGate />
      </ProvideColorMode>,
    );

    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.getByTestId("mode").textContent).toBe("light");
  });

  it("falls back to saved light mode if the hydration gate never mounts", () => {
    Cookies.set("color_scheme", "light");

    render(
      <ProvideColorMode waitForContentHydration>
        <ModeProbe />
      </ProvideColorMode>,
    );

    act(() => {
      vi.advanceTimersByTime(500);
    });
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.getByTestId("mode").textContent).toBe("light");
  });
});
