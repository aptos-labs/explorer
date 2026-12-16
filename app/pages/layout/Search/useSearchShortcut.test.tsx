// @vitest-environment jsdom
import {cleanup, fireEvent, render} from "@testing-library/react";
import {useRef} from "react";
import {afterEach, describe, expect, it} from "vitest";
import {useSearchShortcut} from "./useSearchShortcut";

function ShortcutHarness() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  useSearchShortcut(inputRef);

  return (
    <div>
      <input
        ref={inputRef}
        data-testid="search-input"
        style={{display: "block"}}
      />
      <input data-testid="other-input" />
    </div>
  );
}

afterEach(cleanup);

describe("useSearchShortcut", () => {
  it("focuses the search input when pressing / outside editable fields", () => {
    const {getByTestId} = render(<ShortcutHarness />);
    const searchInput = getByTestId("search-input") as HTMLInputElement;
    // jsdom sets offsetParent to null by default; stub a visible parent.
    Object.defineProperty(searchInput, "offsetParent", {
      value: document.body,
      configurable: true,
    });

    fireEvent.keyDown(window, {key: "/"});
    expect(document.activeElement).toBe(searchInput);
  });

  it("ignores / while typing inside another input", () => {
    const {getByTestId} = render(<ShortcutHarness />);
    const searchInput = getByTestId("search-input") as HTMLInputElement;
    const otherInput = getByTestId("other-input") as HTMLInputElement;
    Object.defineProperty(searchInput, "offsetParent", {
      value: document.body,
      configurable: true,
    });

    otherInput.focus();
    fireEvent.keyDown(otherInput, {key: "/"});
    expect(document.activeElement).toBe(otherInput);
  });

  it("focuses the search input on Cmd/Ctrl+K", () => {
    const {getByTestId} = render(<ShortcutHarness />);
    const searchInput = getByTestId("search-input") as HTMLInputElement;
    Object.defineProperty(searchInput, "offsetParent", {
      value: document.body,
      configurable: true,
    });

    fireEvent.keyDown(window, {key: "k", metaKey: true});
    expect(document.activeElement).toBe(searchInput);
  });
});
