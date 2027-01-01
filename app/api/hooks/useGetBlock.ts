import type {Block} from "@aptos-labs/ts-sdk";
import {useQuery} from "@tanstack/react-query";
import type {ResponseError} from "../../api/client";
import {useNetworkValue, useSdkV2Client} from "../../global-config";
import {getBlockByHeight, getBlockByVersion} from "../v2";

const IMMUTABLE_BLOCK_GC_TIME = 24 * 60 * 60 * 1000;

export function useGetBlockByHeight({
  height,
  withTransactions = true,
  enabled = true,
  gcTime = IMMUTABLE_BLOCK_GC_TIME,
}: {
  height: number;
  withTransactions?: boolean;
  enabled?: boolean;
  gcTime?: number;
}) {
  const networkValue = useNetworkValue();
  const sdkV2Client = useSdkV2Client();
  const isValidHeight = Number.isSafeInteger(height) && height >= 0;

  return useQuery<Block, ResponseError>({
    queryKey: ["block", height, withTransactions, networkValue],
    queryFn: () => getBlockByHeight({height, withTransactions}, sdkV2Client),
    enabled: enabled && isValidHeight,
    // Confirmed blocks are immutable once finalized
    staleTime: Number.POSITIVE_INFINITY,
    gcTime,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
}

export function useGetBlockByVersion({
  version,
  withTransactions = true,
  enabled = true,
}: {
  version: number;
  withTransactions?: boolean;
  enabled?: boolean;
}) {
  const networkValue = useNetworkValue();
  const sdkV2Client = useSdkV2Client();
  const isValidVersion = Number.isSafeInteger(version) && version >= 0;

  return useQuery<Block, ResponseError>({
    queryKey: ["blockByVersion", version, withTransactions, networkValue],
    queryFn: () => getBlockByVersion({version, withTransactions}, sdkV2Client),
    enabled: enabled && isValidVersion,
    // Confirmed blocks are immutable once finalized
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: IMMUTABLE_BLOCK_GC_TIME,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
}
