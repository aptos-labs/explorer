import type {Types} from "~/types/aptos";
import {tryStandardizeAddress} from "../../../utils";

export type FungibleAssetBurn = {
  actionType: "fungible asset burn";
  asset: string;
  amount: string;
  decimals: number;
  symbol: string;
};

// Only recognise reviewed event types from known deployments. A Withdraw event
// or an arbitrary event named Burn is not evidence that tokens were burned.
// GoatBurned is emitted after buyback::burn_held_goat verifies the supply decrease.
const BURN_EVENTS: Record<
  string,
  {network: string; asset: string; decimals: number; symbol: string}
> = {
  "0x9e37f9087d724b56053500f2ccf55666fbd75860063340b48f62e7c4774b4aa4::buyback::GoatBurned":
    {
      network: "mainnet",
      asset:
        "0xa4a357a4bc6a3719c8bb669ccbafbe89f7f9bcc42a2949282952e34760a74777",
      decimals: 8,
      symbol: "GOAT",
    },
};

export function parseFungibleAssetBurnEvent(
  event: Types.Event,
  network: string,
): FungibleAssetBurn | undefined {
  const [address, module, name, ...rest] = event.type.split("::");
  if (rest.length > 0) return undefined;
  const publisher = tryStandardizeAddress(address);
  if (!publisher) return undefined;
  const known = BURN_EVENTS[`${publisher}::${module}::${name}`];
  if (!known || known.network !== network) return undefined;

  const amount: unknown = event.data?.amount;
  if (typeof amount !== "string" || !/^\d+$/.test(amount)) return undefined;
  const value = BigInt(amount);
  if (value === 0n || value > 18446744073709551615n) return undefined;

  return {
    actionType: "fungible asset burn",
    asset: known.asset,
    amount: value.toString(),
    decimals: known.decimals,
    symbol: known.symbol,
  };
}
