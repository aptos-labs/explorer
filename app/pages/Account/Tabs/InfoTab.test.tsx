// @vitest-environment jsdom
import {Account, SigningSchemeInput} from "@aptos-labs/ts-sdk";
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {cleanup, render, screen} from "@testing-library/react";
import type {ReactNode} from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import type {AccountKeyTypeResult} from "../../../api/hooks/useGetAccountKeyType";
// Covers FEAT-ACCOUNT-010 — Info Tab public key display & auth-key verification
import {extractAccountPublicKeyFromSignature} from "../utils/accountPublicKey";
import InfoTab from "./InfoTab";

const mockUseGetAccountKeyType = vi.fn();
const mockUseGetObjectRefs = vi.fn();

vi.mock("../../../api/hooks/useGetAccountKeyType", () => ({
  useGetAccountKeyType: (...args: unknown[]) =>
    mockUseGetAccountKeyType(...args),
}));

vi.mock("../../../api/hooks/useGetObjectRefs", () => ({
  useGetObjectRefs: (...args: unknown[]) => mockUseGetObjectRefs(...args),
}));

const lightTheme = createTheme({palette: {mode: "light"}});

function withTheme(ui: ReactNode) {
  return <ThemeProvider theme={lightTheme}>{ui}</ThemeProvider>;
}

describe("FEAT-ACCOUNT-010 — InfoTab Public Key row", () => {
  afterEach(() => {
    cleanup();
    mockUseGetAccountKeyType.mockReset();
    mockUseGetObjectRefs.mockReset();
  });

  function setupDefaults(
    keyTypeState: {
      data?: AccountKeyTypeResult;
      isLoading?: boolean;
      error?: unknown;
    } = {},
  ) {
    mockUseGetObjectRefs.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
    });
    mockUseGetAccountKeyType.mockReturnValue({
      data: keyTypeState.data,
      isLoading: keyTypeState.isLoading ?? false,
      error: keyTypeState.error ?? null,
    });
  }

  it("shows Unknown (not recorded on-chain yet) when account has submitted 0 transactions", () => {
    const account = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    });
    const addr = account.accountAddress.toStringLong();
    setupDefaults({
      data: {
        keyType: null,
        publicKey: null,
        transactionVersion: null,
        transactionHash: null,
      },
    });

    render(
      withTheme(
        <InfoTab
          address={addr}
          accountData={{sequence_number: "0", authentication_key: addr}}
          objectData={undefined}
        />,
      ),
    );

    expect(screen.getByText("Public Key:")).toBeTruthy();
    expect(
      screen.getByText("Unknown (not recorded on-chain yet)"),
    ).toBeTruthy();
  });

  it("displays the public key when its derived authentication key matches on-chain authentication_key", () => {
    const account = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    });
    const addr = account.accountAddress.toStringLong();
    const pkHex = account.publicKey.toString();
    const publicKey = extractAccountPublicKeyFromSignature({
      type: "ed25519_signature",
      public_key: pkHex,
      signature: `0x${"11".repeat(64)}`,
    });

    setupDefaults({
      data: {
        keyType: {scheme: "Ed25519", rawType: "ed25519_signature"},
        publicKey,
        transactionVersion: "123456",
        transactionHash: "0xhash",
      },
    });

    render(
      withTheme(
        <InfoTab
          address={addr}
          accountData={{sequence_number: "5", authentication_key: addr}}
          objectData={undefined}
        />,
      ),
    );

    expect(screen.getByText("Public Key:")).toBeTruthy();
    expect(screen.getByText(pkHex)).toBeTruthy();
    expect(screen.getByRole("button", {name: "Copy public key"})).toBeTruthy();
    expect(
      screen.getByText("Verified against authentication key (from txn 123456)"),
    ).toBeTruthy();
    expect(
      screen.queryByText("Unknown (not recorded on-chain yet)"),
    ).toBeNull();
  });

  it("hides the public key and shows Unknown when the authentication key does not match (rotated key)", () => {
    const oldAccount = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    });
    const newAccount = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    });
    const oldPkHex = oldAccount.publicKey.toString();
    const oldPublicKey = extractAccountPublicKeyFromSignature({
      type: "ed25519_signature",
      public_key: oldPkHex,
      signature: `0x${"11".repeat(64)}`,
    });

    setupDefaults({
      data: {
        keyType: {scheme: "Ed25519", rawType: "ed25519_signature"},
        publicKey: oldPublicKey,
        transactionVersion: "123456",
        transactionHash: "0xhash",
      },
    });

    render(
      withTheme(
        <InfoTab
          address={oldAccount.accountAddress.toStringLong()}
          accountData={{
            sequence_number: "5",
            authentication_key: newAccount.accountAddress.toStringLong(),
          }}
          objectData={undefined}
        />,
      ),
    );

    expect(screen.queryByText(oldPkHex)).toBeNull();
    expect(
      screen.getByText("Unknown (not recorded on-chain yet)"),
    ).toBeTruthy();
  });

  it("displays all sub-key public keys for a verified MultiKey account", () => {
    const ed = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: false,
    });
    const pqHex = `0x${"ab".repeat(32)}`;
    const publicKey = extractAccountPublicKeyFromSignature({
      type: "single_sender",
      public_keys: [
        {type: "ed25519", value: ed.publicKey.publicKey.toString()},
        {type: "slh_dsa__sha2_128s", value: pqHex},
      ],
      signatures: [],
      signatures_required: 2,
    });
    expect(publicKey).not.toBeNull();

    setupDefaults({
      data: {
        keyType: {
          scheme: "MultiKey",
          rawType: "single_sender",
          signaturesRequired: 2,
          totalKeys: 2,
          subKeys: [
            {type: "ed25519", display: "Ed25519"},
            {type: "slh_dsa__sha2_128s", display: "SLH-DSA-SHA2-128s"},
          ],
        },
        publicKey,
        transactionVersion: "999",
        transactionHash: "0xhash",
      },
    });

    render(
      withTheme(
        <InfoTab
          address={publicKey?.derivedAuthenticationKey ?? "0x1"}
          accountData={{
            sequence_number: "1",
            authentication_key: publicKey?.derivedAuthenticationKey ?? "0x1",
          }}
          objectData={undefined}
        />,
      ),
    );

    expect(screen.getByText(ed.publicKey.publicKey.toString())).toBeTruthy();
    expect(screen.getByText(pqHex)).toBeTruthy();
    expect(
      screen.getByRole("button", {name: "Copy public key 1"}),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {name: "Copy public key 2"}),
    ).toBeTruthy();
  });

  it("displays ML-DSA-44 Single Key chip, Post-Quantum badge, and verified public key", () => {
    const mlDsa44PublicKeyHex = `0x${"ab".repeat(1312)}`;
    const publicKey = extractAccountPublicKeyFromSignature({
      type: "single_sender",
      public_key: {type: "ml_dsa44", value: mlDsa44PublicKeyHex},
      signature: {type: "ml_dsa44", value: "0xabcd"},
    });
    expect(publicKey).not.toBeNull();

    setupDefaults({
      data: {
        keyType: {
          scheme: "Single Key",
          innerType: "ML-DSA-44",
          rawType: "single_sender",
          subKeys: [{type: "ml_dsa44", display: "ML-DSA-44"}],
          totalKeys: 1,
        },
        publicKey,
        transactionVersion: "204",
        transactionHash: "0xhash",
      },
    });

    const authKey = publicKey?.derivedAuthenticationKey ?? "0x1";
    render(
      withTheme(
        <InfoTab
          address={authKey}
          accountData={{sequence_number: "1", authentication_key: authKey}}
          objectData={undefined}
        />,
      ),
    );

    expect(screen.getByText("Single Key (ML-DSA-44)")).toBeTruthy();
    expect(screen.getByTestId("pq-signature-badge")).toBeTruthy();
    expect(screen.getByRole("button", {name: "Copy public key"})).toBeTruthy();
    expect(
      screen.getByText("Verified against authentication key (from txn 204)"),
    ).toBeTruthy();
  });

  it("shows loading and error states while inspecting the latest transaction", () => {
    const addr = `0x${"01".repeat(32)}`;
    setupDefaults({isLoading: true});

    const {rerender} = render(
      withTheme(
        <InfoTab
          address={addr}
          accountData={{sequence_number: "2", authentication_key: addr}}
          objectData={undefined}
        />,
      ),
    );
    expect(
      screen.getAllByText("Inspecting latest transaction...").length,
    ).toBeGreaterThanOrEqual(1);

    setupDefaults({error: new Error("boom")});
    rerender(
      withTheme(
        <InfoTab
          address={addr}
          accountData={{sequence_number: "2", authentication_key: addr}}
          objectData={undefined}
        />,
      ),
    );
    expect(screen.getByText(/Failed to determine public key\./)).toBeTruthy();
  });

  it("displays Derivable Account Abstraction, Account Abstraction, Passkey, and No Account Signature key types", () => {
    const addr = `0x${"aa".repeat(32)}`;
    setupDefaults({
      data: {
        keyType: {
          scheme: "Derivable Account Abstraction",
          innerType: "Solana",
          rawType: "abstract_signature",
        },
        publicKey: null,
        transactionVersion: "4200",
        transactionHash: "0xdaa",
      },
    });

    const {rerender} = render(
      withTheme(
        <InfoTab
          address={addr}
          accountData={{sequence_number: "1", authentication_key: addr}}
          objectData={undefined}
        />,
      ),
    );
    expect(
      screen.getByText("Derivable Account Abstraction (Solana)"),
    ).toBeTruthy();

    setupDefaults({
      data: {
        keyType: {
          scheme: "Single Key",
          innerType: "Passkey / Secp256r1 ECDSA",
          rawType: "single_sender",
          subKeys: [{type: "secp256r1_ecdsa", display: "Secp256r1 ECDSA"}],
          totalKeys: 1,
        },
        publicKey: null,
        transactionVersion: "4201",
        transactionHash: "0xpasskey",
      },
    });
    rerender(
      withTheme(
        <InfoTab
          address={addr}
          accountData={{sequence_number: "1", authentication_key: addr}}
          objectData={undefined}
        />,
      ),
    );
    expect(
      screen.getByText("Single Key (Passkey / Secp256r1 ECDSA)"),
    ).toBeTruthy();

    setupDefaults({
      data: {
        keyType: {
          scheme: "No Account Signature",
          rawType: "no_account_signature",
        },
        publicKey: null,
        transactionVersion: "4202",
        transactionHash: "0xnosig",
      },
    });
    rerender(
      withTheme(
        <InfoTab
          address={addr}
          accountData={{sequence_number: "1", authentication_key: addr}}
          objectData={undefined}
        />,
      ),
    );
    expect(screen.getByText("No Account Signature")).toBeTruthy();
  });

  it("displays inferred key type and verified public key for a stateless/orderless account with sequence_number 0", () => {
    const account = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: false,
    });
    const addr = account.accountAddress.toStringLong();
    const pkHex = account.publicKey.publicKey.toString();
    const publicKey = extractAccountPublicKeyFromSignature({
      type: "single_sender",
      public_key: {type: "ed25519", value: pkHex},
      signature: {type: "ed25519", value: `0x${"11".repeat(64)}`},
    });

    setupDefaults({
      data: {
        keyType: {
          scheme: "Single Key",
          innerType: "Ed25519",
          rawType: "single_sender",
          subKeys: [{type: "ed25519", display: "Ed25519"}],
          totalKeys: 1,
        },
        publicKey,
        transactionVersion: "8888",
        transactionHash: "0xorderless",
      },
    });

    render(
      withTheme(
        <InfoTab
          address={addr}
          accountData={{sequence_number: "0", authentication_key: addr}}
          objectData={undefined}
        />,
      ),
    );

    expect(screen.getByText("Single Key (Ed25519)")).toBeTruthy();
    expect(screen.getByText(pkHex)).toBeTruthy();
    expect(
      screen.getByText("Inferred from transaction version 8888"),
    ).toBeTruthy();
  });
});
