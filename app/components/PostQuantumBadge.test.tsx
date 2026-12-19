// @vitest-environment jsdom
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import type {ReactNode} from "react";
import {afterEach, describe, expect, it} from "vitest";
import type {Types} from "~/types/aptos";
// Covers FEAT-TXN-017 — Post-Quantum Signature Indicator
import {
  PostQuantumBadge,
  PostQuantumSignatureBanner,
  PostQuantumTransactionBadge,
} from "./PostQuantumBadge";

const lightTheme = createTheme({palette: {mode: "light"}});

function withTheme(ui: ReactNode) {
  return <ThemeProvider theme={lightTheme}>{ui}</ThemeProvider>;
}

const fullPqInfo = {
  schemes: ["SLH-DSA-SHA2-128s"],
  rawTypes: ["slh_dsa__sha2_128s"],
  signerRoles: ["sender" as const],
  allSignersPostQuantum: true,
};

const partialPqInfo = {
  schemes: ["SLH-DSA-SHA2-128s"],
  rawTypes: ["slh_dsa__sha2_128s"],
  signerRoles: ["sender" as const],
  allSignersPostQuantum: false,
};

const mlDsa44PqInfo = {
  schemes: ["ML-DSA-44"],
  rawTypes: ["ml_dsa44"],
  signerRoles: ["sender" as const],
  allSignersPostQuantum: true,
};

const mixedPqInfo = {
  schemes: ["ML-DSA-44", "SLH-DSA-SHA2-128s"],
  rawTypes: ["ml_dsa44", "slh_dsa__sha2_128s"],
  signerRoles: ["sender" as const, "secondary_signer" as const],
  allSignersPostQuantum: true,
};

describe("FEAT-TXN-017 — PostQuantumBadge", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders compact lock + PQ pill with Post-Quantum aria-label", () => {
    const {getByTestId} = render(
      withTheme(<PostQuantumBadge info={fullPqInfo} variant="compact" />),
    );
    const badge = getByTestId("pq-signature-badge");
    expect(badge.textContent).toBe("PQ");
    expect(badge.getAttribute("aria-label")).toBe(
      "Post-Quantum signature (SLH-DSA-SHA2-128s)",
    );
    expect(badge.querySelector("svg")).toBeTruthy();
  });

  it("renders title chip with lock icon, Post-Quantum label, and scheme", () => {
    const {getByTestId} = render(
      withTheme(<PostQuantumBadge info={fullPqInfo} variant="title" />),
    );
    const badge = getByTestId("pq-signature-badge");
    expect(badge.textContent).toContain("Post-Quantum");
    expect(badge.textContent).toContain("SLH-DSA-SHA2-128s");
    expect(badge.querySelector("svg")).toBeTruthy();
  });

  it("renders title chip without scheme when showScheme is false", () => {
    const {getByTestId} = render(
      withTheme(
        <PostQuantumBadge
          info={fullPqInfo}
          variant="title"
          showScheme={false}
        />,
      ),
    );
    const badge = getByTestId("pq-signature-badge");
    expect(badge.textContent).toBe("Post-Quantum");
  });

  it("renders PostQuantumTransactionBadge only for transactions with PQ signatures", () => {
    const pqTxn = {
      type: "user_transaction",
      version: "42",
      hash: "0x1",
      signature: {
        type: "single_sender",
        public_key: {type: "slh_dsa__sha2_128s", value: "0xaa"},
        signature: {type: "slh_dsa__sha2_128s", value: "0xbb"},
      },
    } as unknown as Types.Transaction;

    const classicalTxn = {
      type: "user_transaction",
      version: "43",
      hash: "0x2",
      signature: {
        type: "ed25519_signature",
        public_key: "0xaa",
        signature: "0xbb",
      },
    } as unknown as Types.Transaction;

    const {queryByTestId, rerender} = render(
      withTheme(
        <PostQuantumTransactionBadge transaction={pqTxn} variant="compact" />,
      ),
    );
    expect(queryByTestId("pq-signature-badge")).toBeTruthy();

    rerender(
      withTheme(
        <PostQuantumTransactionBadge
          transaction={classicalTxn}
          variant="compact"
        />,
      ),
    );
    expect(queryByTestId("pq-signature-badge")).toBeNull();

    const mlDsaTxn = {
      type: "user_transaction",
      version: "44",
      hash: "0x3",
      signature: {
        type: "single_sender",
        public_key: {type: "ml_dsa44", value: "0xaa"},
        signature: {type: "ml_dsa44", value: "0xbb"},
      },
    } as unknown as Types.Transaction;

    rerender(
      withTheme(
        <PostQuantumTransactionBadge transaction={mlDsaTxn} variant="title" />,
      ),
    );
    const mlDsaBadge = queryByTestId("pq-signature-badge");
    expect(mlDsaBadge?.textContent).toContain("Post-Quantum");
    expect(mlDsaBadge?.textContent).toContain("ML-DSA-44");
  });

  it("renders PostQuantumSignatureBanner with scheme, AIP-137 link, and partial signer note for SLH-DSA-SHA2-128s", () => {
    const {getByTestId, container} = render(
      withTheme(<PostQuantumSignatureBanner info={partialPqInfo} />),
    );
    const banner = getByTestId("pq-signature-banner");
    expect(banner.textContent).toContain("Post-Quantum Signature");
    expect(banner.textContent).toContain("SLH-DSA-SHA2-128s");
    expect(banner.textContent).toContain("(AIP-137)");
    expect(banner.textContent).toContain("Post-quantum signer(s): Sender.");

    const link = container.querySelector("a");
    expect(link?.getAttribute("href")).toContain("aip-137");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("renders scheme-neutral PostQuantumSignatureBanner without AIP-137 copy or link for ML-DSA-44-only", () => {
    const {getByTestId, container} = render(
      withTheme(<PostQuantumSignatureBanner info={mlDsa44PqInfo} />),
    );
    const banner = getByTestId("pq-signature-banner");
    expect(banner.textContent).toContain("Post-Quantum Signature");
    expect(banner.textContent).toContain("ML-DSA-44");
    expect(banner.textContent).toContain(
      "Signed with a post-quantum (quantum-resistant) signature (ML-DSA-44) designed to resist quantum computer attacks.",
    );
    expect(banner.textContent).not.toContain("AIP-137");
    expect(container.querySelector("a")).toBeNull();
  });

  it("renders AIP-137 copy and link in PostQuantumSignatureBanner when SLH-DSA-SHA2-128s is paired with ML-DSA-44", () => {
    const {getByTestId, container} = render(
      withTheme(<PostQuantumSignatureBanner info={mixedPqInfo} />),
    );
    const banner = getByTestId("pq-signature-banner");
    expect(banner.textContent).toContain("ML-DSA-44");
    expect(banner.textContent).toContain("SLH-DSA-SHA2-128s");
    expect(banner.textContent).toContain("(AIP-137)");
    const link = container.querySelector("a");
    expect(link?.getAttribute("href")).toContain("aip-137");
  });

  it("shows AIP-137 tooltip copy and link for SLH-DSA-SHA2-128s, and omits them for ML-DSA-44-only", async () => {
    const {getByTestId, unmount} = render(
      withTheme(<PostQuantumBadge info={fullPqInfo} variant="compact" />),
    );
    fireEvent.mouseOver(getByTestId("pq-signature-badge"));
    const slhTooltip = await screen.findByRole("tooltip");
    expect(slhTooltip.textContent).toContain("(AIP-137)");
    expect(slhTooltip.querySelector("a")?.getAttribute("href")).toContain(
      "aip-137",
    );
    unmount();

    const mlRender = render(
      withTheme(<PostQuantumBadge info={mlDsa44PqInfo} variant="compact" />),
    );
    fireEvent.mouseOver(mlRender.getByTestId("pq-signature-badge"));
    const mlTooltip = await screen.findByRole("tooltip");
    expect(mlTooltip.textContent).toContain(
      "Signed with a post-quantum (quantum-resistant) signature (ML-DSA-44) designed to resist quantum computer attacks.",
    );
    expect(mlTooltip.textContent).not.toContain("AIP-137");
    expect(mlTooltip.querySelector("a")).toBeNull();
  });
});
