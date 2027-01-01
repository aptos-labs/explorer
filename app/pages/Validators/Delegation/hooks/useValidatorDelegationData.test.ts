// @vitest-environment jsdom
// Covers FEAT-VALIDATORS-002 — network-scoped query keys without AptosClient instances
import {renderHook} from "@testing-library/react";
import {describe, expect, it, vi} from "vitest";

const useQueryMock = vi.hoisted(() =>
  vi.fn((_options?: unknown) => ({
    data: undefined,
    isLoading: false,
    error: null,
  })),
);

const mockAptosClient = {id: "aptos-client-instance"};

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

vi.mock("../../../../api", () => ({
  getValidatorCommissionAndState: vi.fn(),
}));

vi.mock("../../../../api/hooks", () => ({
  useGetDelegatedStakingPoolList: () => ({
    delegatedStakingPools: [
      {
        staking_pool_address: "0xpool1",
        current_staking_pool: {operator_address: "0xop1"},
      },
    ],
    loading: false,
  }),
}));

vi.mock("../../../../api/hooks/useGetValidators", () => ({
  useGetValidators: () => ({
    validators: [
      {
        owner_address: "0xpool1",
        operator_address: "0xop1",
        voting_power: "100",
        governance_voting_record: "",
        last_epoch: 1,
        last_epoch_performance: "",
        liveness: 100,
        rewards_growth: 100,
        apt_rewards_distributed: 10,
      },
    ],
    isLoading: false,
  }),
}));

vi.mock("../../../../context/wallet-adapter", () => ({
  useWallet: () => ({
    connected: true,
    account: {address: "0x1"},
  }),
}));

vi.mock("../../../../global-config/GlobalConfig", () => ({
  useAptosClient: () => mockAptosClient,
  useNetworkName: () => "mainnet",
  useNetworkValue: () => "https://api.mainnet.aptoslabs.com/v1",
}));

vi.mock("./validatorDataService", () => ({
  getBatchDelegatorCounts: vi.fn(),
  getBatchUserStakes: vi.fn(),
}));

import {useValidatorDelegationData} from "./useValidatorDelegationData";

describe("useValidatorDelegationData query key hygiene", () => {
  it("uses networkValue/networkName instead of aptosClient in query keys", () => {
    useQueryMock.mockClear();
    renderHook(() => useValidatorDelegationData());

    const keys = useQueryMock.mock.calls.map(
      (call) => (call[0] as {queryKey: unknown[]}).queryKey,
    );

    const commissionKey = keys.find(
      (k) => k[0] === "validatorCommisionAndState",
    );
    const stakesKey = keys.find((k) => k[0] === "batchUserStakes");

    expect(commissionKey).toEqual([
      "validatorCommisionAndState",
      "https://api.mainnet.aptoslabs.com/v1",
      "0xpool1",
    ]);
    expect(commissionKey).not.toContain(mockAptosClient);

    expect(stakesKey).toEqual([
      "batchUserStakes",
      "0x0000000000000000000000000000000000000000000000000000000000000001",
      ["0xpool1"],
      "mainnet",
      "https://api.mainnet.aptoslabs.com/v1",
    ]);
    expect(stakesKey).not.toContain(mockAptosClient);
  });
});
