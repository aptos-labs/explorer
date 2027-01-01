import {Grid, Skeleton, Stack} from "@mui/material";
import {useParams} from "@tanstack/react-router";
import {useMemo} from "react";
import {ResponseErrorType} from "../../api/client";
import {
  useGetDelegatedStakingPool,
  useGetDelegationNodeCommissionChange,
  useGetDelegationNodeInfo,
} from "../../api/hooks/delegations";
import {useGetAccountResource} from "../../api/hooks/useGetAccountResource";
import {useGetValidatorPageSkeletonLoading} from "../../api/hooks/useGetValidatorPageSkeletonLoading";
import {useGetValidators} from "../../api/hooks/useGetValidators";
import {moveResourceData, toMoveResource} from "../../api/moveResource";
import {Banner} from "../../components/Banner";
import {useWallet} from "../../context/wallet-adapter";
import {useTranslation} from "../../i18n";
import {tryStandardizeAddress} from "../../utils";
import AccountError from "../Account/Error";
import PageHeader from "../layout/PageHeader";
import {DelegationStateContext} from "./context/DelegationContext";
import ValidatorDetailCard from "./DetailCard";
import MyDepositsSection from "./MyDepositsSection";
import {
  resolveValidatorData,
  type StakePoolResourceData,
} from "./resolveValidatorData";
import ValidatorStakingBar from "./StakingBar";
import ValidatorTitle from "./Title";

export default function ValidatorPage() {
  const {t} = useTranslation();
  const params = useParams({strict: false}) as {address?: string};
  const address = params?.address ?? "";
  const addressHex = useMemo(() => tryStandardizeAddress(address), [address]);
  const {validators} = useGetValidators({enabled: Boolean(addressHex)});
  const {connected} = useWallet();
  const {
    data: accountResource,
    error,
    isLoading,
  } = useGetAccountResource(addressHex, "0x1::stake::StakePool");
  const {
    setIsMyDepositsSectionSkeletonLoading,
    setIsStakingBarSkeletonLoading,
    isSkeletonLoading,
  } = useGetValidatorPageSkeletonLoading();

  const {delegatedStakingPool} = useGetDelegatedStakingPool(addressHex);

  const validator = useMemo(
    () =>
      addressHex
        ? resolveValidatorData({
            addressHex,
            validators,
            delegatedStakingPools: delegatedStakingPool
              ? [delegatedStakingPool]
              : [],
            stakePool: moveResourceData<StakePoolResourceData>(accountResource),
          })
        : undefined,
    [addressHex, validators, delegatedStakingPool, accountResource],
  );

  const validatorAddress = validator?.owner_address ?? addressHex ?? "";
  const {commission} = useGetDelegationNodeInfo({
    validatorAddress,
  });
  const {nextCommission} = useGetDelegationNodeCommissionChange({
    validatorAddress,
  });

  if (!addressHex) {
    return (
      <AccountError
        error={{
          type: ResponseErrorType.INVALID_INPUT,
          message: t("staking.invalidAddress"),
        }}
      />
    );
  }

  if (error) {
    return <AccountError error={error} />;
  }

  if (isLoading) {
    return (
      <Grid container>
        <PageHeader />
        <Grid size={{xs: 12}}>
          <Stack direction="column" spacing={4}>
            <ValidatorTitle address={addressHex} isSkeletonLoading />
            <Skeleton variant="rounded" height={88} />
            <Skeleton variant="rounded" height={200} />
          </Stack>
        </Grid>
      </Grid>
    );
  }

  if (!validator || !accountResource) {
    return (
      <AccountError
        error={{
          type: ResponseErrorType.NOT_FOUND,
          message: t("notFound.validatorBody"),
        }}
        notFoundTitle={t("notFound.validatorTitle")}
        notFoundMessage={t("notFound.validatorBody")}
      />
    );
  }

  return (
    <DelegationStateContext.Provider
      value={{
        accountResource: toMoveResource(
          "0x1::stake::StakePool",
          accountResource,
        ),
        validator,
      }}
    >
      <Grid container>
        <PageHeader />
        <Grid size={{xs: 12}}>
          <Stack direction="column" spacing={4}>
            <ValidatorTitle
              address={addressHex}
              isSkeletonLoading={isSkeletonLoading}
            />
            {nextCommission && commission !== nextCommission && (
              <Banner
                pillText={t("accountUi.pill.info")}
                pillColor="warning"
                sx={{marginBottom: 2}}
              >
                {t("staking.commissionUpdate", {
                  current: commission ?? "",
                  next: nextCommission ?? "",
                })}
              </Banner>
            )}

            <ValidatorStakingBar
              setIsStakingBarSkeletonLoading={setIsStakingBarSkeletonLoading}
              isSkeletonLoading={isSkeletonLoading}
            />
            <ValidatorDetailCard isSkeletonLoading={isSkeletonLoading} />
            {connected && (
              <MyDepositsSection
                setIsMyDepositsSectionSkeletonLoading={
                  setIsMyDepositsSectionSkeletonLoading
                }
                isSkeletonLoading={isSkeletonLoading}
              />
            )}
          </Stack>
        </Grid>
      </Grid>
    </DelegationStateContext.Provider>
  );
}
