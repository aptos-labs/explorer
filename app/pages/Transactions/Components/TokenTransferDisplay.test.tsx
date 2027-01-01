// @vitest-environment jsdom
// Covers FEAT-TXLIST-003 / FEAT-ACCOUNT-006 — TokenTransferDisplay indexerActivities path
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {cleanup, render, screen} from "@testing-library/react";
import type React from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import type {Types} from "~/types/aptos";
import getDesignTokens from "../../../themes/theme";
import TokenTransferDisplay from "./TokenTransferDisplay";

const mockUseGetCoinList = vi.fn();
const mockUseNetworkName = vi.fn();

vi.mock("../../../api/hooks/useGetCoinList", () => ({
  useGetCoinList: (...args: unknown[]) => mockUseGetCoinList(...args),
}));

vi.mock("../../../global-config/GlobalConfig", () => ({
  useNetworkName: () => mockUseNetworkName(),
}));

vi.mock("../../../components/Table/VerifiedCell", () => ({
  VerifiedType: {
    NATIVE_TOKEN: "NATIVE_TOKEN",
    LABS_VERIFIED: "LABS_VERIFIED",
    COMMUNITY_VERIFIED: "COMMUNITY_VERIFIED",
    UNVERIFIED: "UNVERIFIED",
  },
  verifiedLevel: ({id}: {id: string}) => ({
    level:
      id ===
      "0x000000000000000000000000000000000000000000000000000000000000000a"
        ? "NATIVE_TOKEN"
        : "UNVERIFIED",
  }),
}));

vi.mock(
  "../../../components/IndividualPageContent/ContentValue/CurrencyValue",
  () => ({
    default: ({
      amount,
      currencyCode,
    }: {
      amount: string;
      currencyCode?: string;
    }) => (
      <span data-testid="currency-value">
        {amount} {currencyCode ?? ""}
      </span>
    ),
  }),
);

const theme = createTheme(getDesignTokens("light"));

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);
}

const RECEIVER =
  "0x0000000000000000000000000000000000000000000000000000000000000bbb";

function makeSyntheticTxn(): Types.Transaction_UserTransaction {
  return {
    type: "user_transaction",
    version: "100",
    hash: "",
    state_change_hash: "",
    event_root_hash: "",
    state_checkpoint_hash: null,
    gas_used: "10",
    success: true,
    vm_status: "Executed successfully",
    accumulator_root_hash: "",
    changes: [],
    sender:
      "0x0000000000000000000000000000000000000000000000000000000000000aaa",
    sequence_number: "1",
    max_gas_amount: "100",
    gas_unit_price: "100",
    expiration_timestamp_secs: "1767225660",
    payload: {
      type: "entry_function_payload",
      function: "0x1::aptos_account::transfer",
      type_arguments: [],
      arguments: [],
    },
    events: [
      {
        guid: {creation_number: "0", account_address: "0x0"},
        sequence_number: "0",
        type: "0x1::transaction_fee::FeeStatement",
        data: {total_charge_gas_units: "10", storage_fee_refund_octas: "0"},
      },
    ],
    timestamp: "1767225600000000",
  };
}

describe("FEAT-TXLIST-003 — TokenTransferDisplay indexerActivities", () => {
  afterEach(() => {
    cleanup();
    mockUseGetCoinList.mockReset();
    mockUseNetworkName.mockReset();
  });

  it("renders verified transfers from indexerActivities and enables coin list lookup", () => {
    mockUseNetworkName.mockReturnValue("mainnet");
    mockUseGetCoinList.mockReturnValue({data: undefined});

    renderWithTheme(
      <TokenTransferDisplay
        transaction={makeSyntheticTxn()}
        address={RECEIVER}
        indexerActivities={[
          {
            transaction_version: 100,
            amount: "250000000",
            asset_type: "0xa",
            owner_address: RECEIVER,
            type: "0x1::fungible_asset::Deposit",
            metadata: {asset_type: "0xa", decimals: 8, symbol: "APT"},
          },
        ]}
      />,
    );

    expect(mockUseGetCoinList).toHaveBeenCalledWith({enabled: true});
    expect(screen.getByTestId("currency-value").textContent).toContain(
      "250000000 APT",
    );
  });

  it("skips coin list lookup when indexerActivities is empty despite synthetic FeeStatement event", () => {
    mockUseNetworkName.mockReturnValue("mainnet");
    mockUseGetCoinList.mockReturnValue({data: undefined});

    renderWithTheme(
      <TokenTransferDisplay
        transaction={makeSyntheticTxn()}
        indexerActivities={[]}
      />,
    );

    expect(mockUseGetCoinList).toHaveBeenCalledWith({enabled: false});
    expect(screen.getByText("-")).toBeTruthy();
  });
});
