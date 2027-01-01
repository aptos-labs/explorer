import type {Block} from "@aptos-labs/ts-sdk";
import {getTimeDiffInSeconds, parseTimestamp} from "../../pages/utils";
import {useGetBlockByHeight} from "./useGetBlock";

const TPS_FREQUENCY = 600; // calculate TPS every 600 blocks
export const TPS_BLOCK_GC_TIME = 5 * 60 * 1000;

function calculateTPS(startBlock: Block, endBlock: Block): number | null {
  // Ensure blocks have required data
  if (
    !startBlock?.block_timestamp ||
    !endBlock?.block_timestamp ||
    !startBlock?.last_version ||
    !endBlock?.last_version
  ) {
    return null;
  }

  const startTransactionVersion = parseInt(startBlock.last_version, 10);
  const endTransactionVersion = parseInt(endBlock.last_version, 10);

  const startTimestamp = parseTimestamp(startBlock.block_timestamp);
  const endTimestamp = parseTimestamp(endBlock.block_timestamp);
  const durationInSec = getTimeDiffInSeconds(startTimestamp, endTimestamp);

  if (durationInSec <= 0) {
    return null;
  }

  return (endTransactionVersion - startTransactionVersion) / durationInSec;
}

export function useGetTPSByBlockHeight(currentBlockHeight: number | undefined) {
  const hasBlockRange =
    currentBlockHeight !== undefined &&
    Number.isSafeInteger(currentBlockHeight) &&
    currentBlockHeight >= TPS_FREQUENCY;

  const {data: startBlock} = useGetBlockByHeight({
    height: hasBlockRange ? currentBlockHeight - TPS_FREQUENCY : 0,
    withTransactions: false,
    enabled: hasBlockRange,
    gcTime: TPS_BLOCK_GC_TIME,
  });
  const {data: endBlock} = useGetBlockByHeight({
    height: hasBlockRange ? currentBlockHeight : 0,
    withTransactions: false,
    enabled: hasBlockRange,
    gcTime: TPS_BLOCK_GC_TIME,
  });

  // Calculate TPS during render instead of using useEffect
  const tps =
    startBlock !== undefined && endBlock !== undefined
      ? calculateTPS(startBlock, endBlock)
      : null;

  return {tps};
}
