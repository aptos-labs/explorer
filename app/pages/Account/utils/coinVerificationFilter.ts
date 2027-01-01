import {VerifiedType} from "../../../components/Table/VerifiedCell";

export enum CoinVerificationFilterType {
  VERIFIED,
  RECOGNIZED,
  ALL,
  NONE, // Turns it off entirely
}

export function matchesCoinVerificationFilter(
  level: VerifiedType,
  filter: CoinVerificationFilterType,
): boolean {
  switch (filter) {
    case CoinVerificationFilterType.VERIFIED:
      return (
        level === VerifiedType.LABS_VERIFIED ||
        level === VerifiedType.COMMUNITY_VERIFIED ||
        level === VerifiedType.NATIVE_TOKEN
      );
    case CoinVerificationFilterType.RECOGNIZED:
      return (
        level === VerifiedType.LABS_VERIFIED ||
        level === VerifiedType.COMMUNITY_VERIFIED ||
        level === VerifiedType.NATIVE_TOKEN ||
        level === VerifiedType.RECOGNIZED
      );
    case CoinVerificationFilterType.ALL:
    case CoinVerificationFilterType.NONE:
      return true;
    default: {
      const _exhaustive: never = filter;
      return _exhaustive;
    }
  }
}
