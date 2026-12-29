// @vitest-environment jsdom
// Covers FEAT-ACCOUNT-002 — BalanceCard progressive Total Portfolio USD display
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {cleanup, render, screen} from "@testing-library/react";
import type {ReactNode} from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import getDesignTokens from "../../themes/theme";
import BalanceCard from "./BalanceCard";

const mockUseGetAccountAPTBalance = vi.fn();
const mockUseGetAccountPortfolioUsd = vi.fn();
const mockUseNetworkName = vi.fn<() => string>();

vi.mock("../../api/hooks/useGetAccountAPTBalance", () => ({
  useGetAccountAPTBalance: (...args: unknown[]) =>
    mockUseGetAccountAPTBalance(...args),
}));

vi.mock("./hooks/useGetAccountPortfolioUsd", () => ({
  useGetAccountPortfolioUsd: (...args: unknown[]) =>
    mockUseGetAccountPortfolioUsd(...args),
}));

vi.mock("../../global-config/GlobalConfig", () => ({
  useNetworkName: () => mockUseNetworkName(),
}));

vi.mock("../../components/Card", () => ({
  Card: ({children}: {children: ReactNode}) => (
    <div data-testid="balance-card">{children}</div>
  ),
}));

vi.mock("../../components/PageLoadSkeletons", () => ({
  BalanceCardSkeleton: () => <div data-testid="balance-card-skeleton" />,
}));

vi.mock("../../components/StyledTooltip", () => ({
  default: ({children}: {children: ReactNode}) => <>{children}</>,
}));

const lightTheme = createTheme(getDesignTokens("light"));

function renderCard(address = "0x1") {
  return render(
    <ThemeProvider theme={lightTheme}>
      <BalanceCard address={address} />
    </ThemeProvider>,
  );
}

describe("FEAT-ACCOUNT-002 — BalanceCard Total Portfolio USD", () => {
  afterEach(() => {
    cleanup();
    mockUseGetAccountAPTBalance.mockReset();
    mockUseGetAccountPortfolioUsd.mockReset();
    mockUseNetworkName.mockReset();
  });

  it("renders skeleton while APT balance is loading", () => {
    mockUseNetworkName.mockReturnValue("mainnet");
    mockUseGetAccountAPTBalance.mockReturnValue({
      data: undefined,
      isLoading: true,
      isPending: true,
    });
    mockUseGetAccountPortfolioUsd.mockReturnValue({
      summary: {
        totalUsd: null,
        pricedAssetCount: 0,
        eligibleAssetCount: 0,
        shareByAssetKey: {},
      },
      aptPriceUsd: null,
      isLoading: true,
      isError: false,
    });

    renderCard();
    expect(screen.getByTestId("balance-card-skeleton")).toBeTruthy();
  });

  it("renders APT balance immediately while portfolio USD loads progressively on Mainnet", () => {
    mockUseNetworkName.mockReturnValue("mainnet");
    mockUseGetAccountAPTBalance.mockReturnValue({
      data: "1000000000", // 10 APT
      isLoading: false,
      isPending: false,
    });
    mockUseGetAccountPortfolioUsd.mockReturnValue({
      summary: {
        totalUsd: null,
        pricedAssetCount: 0,
        eligibleAssetCount: 0,
        shareByAssetKey: {},
      },
      aptPriceUsd: 8.5,
      isLoading: true,
      isError: false,
    });

    renderCard();
    expect(screen.getByText(/10 APT/)).toBeTruthy();
    expect(screen.getByText(/\$85\.00 USD/)).toBeTruthy();
    expect(screen.getByText("Total Portfolio")).toBeTruthy();
  });

  it("displays Total Portfolio USD and priced asset count on Mainnet", () => {
    mockUseNetworkName.mockReturnValue("mainnet");
    mockUseGetAccountAPTBalance.mockReturnValue({
      data: "1000000000", // 10 APT
      isLoading: false,
      isPending: false,
    });
    mockUseGetAccountPortfolioUsd.mockReturnValue({
      summary: {
        totalUsd: 1234.56,
        pricedAssetCount: 3,
        eligibleAssetCount: 4,
        shareByAssetKey: {},
      },
      aptPriceUsd: 10,
      isLoading: false,
      isError: false,
    });

    renderCard();
    expect(screen.getByText(/10 APT/)).toBeTruthy();
    expect(screen.getByText("Total Portfolio")).toBeTruthy();
    expect(screen.getByText(/\$1,234\.56 USD/)).toBeTruthy();
    expect(screen.getByText("3 priced assets")).toBeTruthy();
  });

  it("hides Total Portfolio USD on Testnet and Devnet", () => {
    mockUseNetworkName.mockReturnValue("testnet");
    mockUseGetAccountAPTBalance.mockReturnValue({
      data: "500000000", // 5 APT
      isLoading: false,
      isPending: false,
    });
    mockUseGetAccountPortfolioUsd.mockReturnValue({
      summary: {
        totalUsd: null,
        pricedAssetCount: 0,
        eligibleAssetCount: 0,
        shareByAssetKey: {},
      },
      aptPriceUsd: null,
      isLoading: false,
      isError: false,
    });

    renderCard();
    expect(screen.getByText(/5 APT/)).toBeTruthy();
    expect(screen.queryByText("Total Portfolio")).toBeNull();
  });
});
