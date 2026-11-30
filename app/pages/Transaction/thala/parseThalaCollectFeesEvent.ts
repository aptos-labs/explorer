import type {Types, WriteSetChange_WriteResource} from "~/types/aptos";
import {tryStandardizeAddress} from "../../../utils";

const THALA_CL =
  "0x075b4890de3e312d9425408c43d9a9752b64ab3562a30e89a55bdc568c645920";

export type ThalaCollectFees = {
  actionType: "claim fees";
  dex: typeof THALA_CL;
  assetData: {asset: string; amount: string}[];
};

function isThalaType(type: string, name: string): boolean {
  const [publisher, module, struct, ...rest] = type.split("::");
  return (
    rest.length === 0 &&
    tryStandardizeAddress(publisher) === THALA_CL &&
    module === "pool" &&
    struct === name
  );
}

function parseAmount(amount: unknown): bigint | undefined {
  if (typeof amount !== "string" || !/^\d+$/.test(amount)) return undefined;
  const value = BigInt(amount);
  return value <= 18446744073709551615n ? value : undefined;
}

export function parseThalaCollectFeesEvent(
  event: Types.Event,
  changes: Types.WriteSetChange[],
): ThalaCollectFees | undefined {
  if (!isThalaType(event.type, "CollectFeesEvent")) return undefined;
  const amount0 = parseAmount(event.data?.amount_0);
  const amount1 = parseAmount(event.data?.amount_1);
  if (amount0 === undefined || amount1 === undefined) return undefined;
  if (amount0 === 0n && amount1 === 0n) return undefined;

  const pool = tryStandardizeAddress(event.data?.pool_obj?.inner);
  if (!pool) return undefined;

  // CollectFeesEvent has no asset identifiers. Resolve the matching pool from
  // this transaction, including collections with no accompanying swap.
  const poolChange = changes.find(
    (change) =>
      change.type === "write_resource" &&
      "address" in change &&
      tryStandardizeAddress(change.address) === pool &&
      "data" in change &&
      isThalaType(change.data.type, "Pool"),
  ) as WriteSetChange_WriteResource | undefined;
  const data = poolChange?.data.data;
  const asset0: unknown = data?.metadata_0?.inner;
  const asset1: unknown = data?.metadata_1?.inner;
  if (
    typeof asset0 !== "string" ||
    typeof asset1 !== "string" ||
    !tryStandardizeAddress(asset0) ||
    !tryStandardizeAddress(asset1)
  )
    return undefined;

  const assetData = [
    {asset: asset0, amount: amount0.toString()},
    {asset: asset1, amount: amount1.toString()},
  ].filter(({amount}) => amount !== "0");

  return {actionType: "claim fees", dex: THALA_CL, assetData};
}
