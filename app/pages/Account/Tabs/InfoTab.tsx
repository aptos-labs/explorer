import {
  Box,
  Chip,
  CircularProgress,
  Link,
  Stack,
  Typography,
  useTheme,
} from "@mui/material";
import type React from "react";
import type {Types} from "~/types/aptos";
import {useGetAccountKeyType} from "../../../api/hooks/useGetAccountKeyType";
import {useGetObjectRefs} from "../../../api/hooks/useGetObjectRefs";
import HashButton, {HashType} from "../../../components/HashButton";
import ContentBox from "../../../components/IndividualPageContent/ContentBox";
import ContentRow from "../../../components/IndividualPageContent/ContentRow";
import IntegerValue from "../../../components/IndividualPageContent/ContentValue/IntegerValue";
import EmptyTabContent from "../../../components/IndividualPageContent/EmptyTabContent";
import HexBytesValue from "../../../components/IndividualPageContent/HexBytesValue";
import {ContentRowsSkeleton} from "../../../components/PageLoadSkeletons";
import {PostQuantumBadge} from "../../../components/PostQuantumBadge";
import {useTranslation} from "../../../i18n";
import {tryStandardizeAddress} from "../../../utils";
import {
  humanizePostQuantumScheme,
  isPostQuantumKeyOrSignatureType,
} from "../../../utils/postQuantumSignature";
import {getLearnMoreTooltip} from "../../Transaction/helpers";
import {verifyAccountPublicKey} from "../utils/accountPublicKey";

type InfoTabProps = {
  address: string;
  accountData: Types.AccountData | undefined;
  objectData: Types.MoveResource | undefined;
  /** True while checking whether a stateless address holds funds or has sent transactions. */
  accountInfoPending?: boolean;
};

function RefChip({label, exists}: {label: string; exists: boolean}) {
  return (
    <Chip
      label={label}
      size="small"
      color={exists ? "success" : "default"}
      variant={exists ? "filled" : "outlined"}
      sx={{fontWeight: 500}}
    />
  );
}

export default function InfoTab({
  address,
  accountData,
  objectData,
  accountInfoPending = false,
}: InfoTabProps) {
  const {t} = useTranslation();
  const theme = useTheme();
  const {
    data: objectRefs,
    isLoading: refsLoading,
    error: refsError,
    refetch: refetchObjectRefs,
  } = useGetObjectRefs(address, {enabled: !!objectData});

  const {
    data: keyTypeResult,
    isLoading: keyTypeLoading,
    error: keyTypeError,
    refetch: refetchKeyType,
  } = useGetAccountKeyType(address, accountData?.sequence_number, {
    enabled: !!accountData,
    authenticationKey: accountData?.authentication_key,
  });

  if (accountInfoPending && !accountData && !objectData) {
    return <ContentRowsSkeleton rows={3} />;
  }

  if (!accountData && !objectData) {
    return <EmptyTabContent />;
  }

  let accountInfo = null;
  if (accountData) {
    const keyRotated =
      tryStandardizeAddress(address) !==
      tryStandardizeAddress(accountData.authentication_key);

    const sequenceNumber = Number.parseInt(accountData.sequence_number, 10);
    const hasSequenceNumberTransactions =
      Number.isFinite(sequenceNumber) && sequenceNumber > 0;
    const hasInferredTransaction = Boolean(
      keyTypeResult?.transactionVersion || keyTypeResult?.keyType,
    );
    const hasSubmittedTransactions =
      hasSequenceNumberTransactions || hasInferredTransaction;

    let keyTypeValue: React.ReactNode;
    if (keyTypeLoading) {
      keyTypeValue = (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
          }}
        >
          <CircularProgress size={16} />
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
            }}
          >
            Inspecting latest transaction...
          </Typography>
        </Box>
      );
    } else if (keyTypeError && hasSequenceNumberTransactions) {
      keyTypeValue = (
        <Typography
          variant="body2"
          sx={{
            color: "error",
          }}
        >
          Failed to determine key type.{" "}
          <Link
            component="button"
            variant="body2"
            onClick={() => {
              void refetchKeyType();
            }}
            sx={{verticalAlign: "baseline"}}
          >
            {t("common.tryAgain")}
          </Link>
        </Typography>
      );
    } else if (!hasSubmittedTransactions) {
      keyTypeValue = (
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
          }}
        >
          No transactions submitted yet
        </Typography>
      );
    } else if (keyTypeResult?.keyType) {
      const k = keyTypeResult.keyType;
      const headline =
        k.scheme === "MultiKey" || k.scheme === "Multi-Ed25519"
          ? k.signaturesRequired !== undefined && k.totalKeys !== undefined
            ? `${k.scheme} (${k.signaturesRequired}-of-${k.totalKeys})`
            : k.scheme
          : k.innerType
            ? `${k.scheme} (${k.innerType})`
            : k.scheme;
      const showSubKeys =
        (k.scheme === "MultiKey" || k.scheme === "Multi-Ed25519") &&
        k.subKeys &&
        k.subKeys.length > 0;
      const pqSubKeys = (k.subKeys ?? []).filter((sub) =>
        isPostQuantumKeyOrSignatureType(sub.type),
      );
      const pqAccountInfo =
        pqSubKeys.length > 0
          ? {
              schemes: Array.from(
                new Set(
                  pqSubKeys.map((sub) => humanizePostQuantumScheme(sub.type)),
                ),
              ),
              rawTypes: Array.from(new Set(pqSubKeys.map((sub) => sub.type))),
              signerRoles: ["sender" as const],
              allSignersPostQuantum:
                pqSubKeys.length === (k.subKeys?.length ?? 0),
            }
          : null;
      keyTypeValue = (
        <Stack
          spacing={0.75}
          sx={{
            alignItems: "flex-start",
          }}
        >
          <Stack
            direction="row"
            spacing={0.75}
            useFlexGap
            sx={{alignItems: "center", flexWrap: "wrap"}}
          >
            <Chip
              label={headline}
              size="small"
              color="primary"
              variant="outlined"
              sx={{fontWeight: 500}}
            />
            {pqAccountInfo ? (
              <PostQuantumBadge info={pqAccountInfo} variant="inline" />
            ) : null}
          </Stack>
          {showSubKeys ? (
            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                gap: 0.5,
                alignItems: "center",
              }}
            >
              <Typography
                variant="caption"
                sx={{color: theme.palette.text.secondary, mr: 0.5}}
              >
                Sub-keys:
              </Typography>
              {k.subKeys?.map((sub, i) => (
                <Chip
                  // biome-ignore lint/suspicious/noArrayIndexKey: sub-keys are positional and may repeat
                  key={`${sub.type}-${i}`}
                  label={`${i + 1}. ${sub.display}`}
                  size="small"
                  variant="outlined"
                  sx={{fontWeight: 500}}
                />
              ))}
            </Box>
          ) : null}
          {keyTypeResult.transactionVersion ? (
            <Typography
              variant="caption"
              sx={{color: theme.palette.text.secondary}}
            >
              Inferred from transaction version{" "}
              {keyTypeResult.transactionVersion}
            </Typography>
          ) : null}
        </Stack>
      );
    } else {
      keyTypeValue = (
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
          }}
        >
          Unable to determine from latest transaction
        </Typography>
      );
    }

    const verifiedPublicKey = verifyAccountPublicKey(
      keyTypeResult?.publicKey,
      accountData.authentication_key,
    );

    let publicKeyValue: React.ReactNode;
    if (keyTypeLoading) {
      publicKeyValue = (
        <Box sx={{display: "flex", alignItems: "center", gap: 1}}>
          <CircularProgress size={16} />
          <Typography variant="body2" sx={{color: "text.secondary"}}>
            {t("accountUi.inspectingLatestTransaction")}
          </Typography>
        </Box>
      );
    } else if (keyTypeError && hasSequenceNumberTransactions) {
      publicKeyValue = (
        <Typography variant="body2" sx={{color: "error.main"}}>
          {t("accountUi.failedPublicKey")}{" "}
          <Link
            component="button"
            variant="body2"
            onClick={() => {
              void refetchKeyType();
            }}
            sx={{verticalAlign: "baseline"}}
          >
            {t("common.tryAgain")}
          </Link>
        </Typography>
      );
    } else if (!hasSubmittedTransactions) {
      publicKeyValue = (
        <Typography variant="body2" sx={{color: "text.secondary"}}>
          {t("accountUi.publicKeyUnknown")}
        </Typography>
      );
    } else if (verifiedPublicKey && verifiedPublicKey.keys.length > 0) {
      const isMultiKey =
        verifiedPublicKey.scheme === "MultiKey" ||
        verifiedPublicKey.scheme === "Multi-Ed25519";
      const verificationCaption = keyTypeResult?.transactionVersion
        ? t("accountUi.verifiedAgainstAuthKey", {
            version: keyTypeResult.transactionVersion,
          })
        : t("accountUi.verifiedAgainstAuthKeyNoVersion");
      publicKeyValue = (
        <Stack
          spacing={0.75}
          sx={{alignItems: "flex-start", minWidth: 0, maxWidth: "100%"}}
        >
          {isMultiKey ? (
            verifiedPublicKey.keys.map((pk, i) => (
              <Stack
                // biome-ignore lint/suspicious/noArrayIndexKey: sub-keys are positional and may repeat
                key={`${pk.type}-${pk.value}-${i}`}
                direction={{xs: "column", sm: "row"}}
                spacing={0.75}
                sx={{
                  alignItems: {xs: "flex-start", sm: "center"},
                  minWidth: 0,
                  maxWidth: "100%",
                }}
              >
                <Chip
                  label={`${i + 1}. ${pk.displayType}`}
                  size="small"
                  variant="outlined"
                  sx={{fontWeight: 500, flexShrink: 0}}
                />
                <HexBytesValue
                  hex={pk.value}
                  copyAriaLabel={t("accountUi.copyPublicKeyN", {n: i + 1})}
                />
              </Stack>
            ))
          ) : (
            <HexBytesValue
              hex={verifiedPublicKey.keys[0].value}
              copyAriaLabel={t("accountUi.copyPublicKey")}
            />
          )}
          <Typography
            variant="caption"
            sx={{color: theme.palette.text.secondary}}
          >
            {verificationCaption}
          </Typography>
        </Stack>
      );
    } else {
      publicKeyValue = (
        <Typography variant="body2" sx={{color: "text.secondary"}}>
          {t("accountUi.publicKeyUnknown")}
        </Typography>
      );
    }

    accountInfo = (
      <Box
        sx={{
          marginBottom: 3,
        }}
      >
        <ContentBox>
          <ContentRow
            titleKey="fields.sequenceNumber"
            value={<IntegerValue value={accountData.sequence_number} />}
            tooltip={getLearnMoreTooltip("sequence_number")}
          />
          {keyRotated ? (
            <ContentRow
              titleKey="fields.authenticationKey"
              value={
                <>
                  {`${accountData.authentication_key} `}
                  <span
                    style={{marginLeft: 8, color: theme.palette.text.secondary}}
                  >
                    (rotated)
                  </span>
                </>
              }
              tooltip={getLearnMoreTooltip("authentication_key")}
            />
          ) : (
            <ContentRow
              titleKey="fields.authenticationKey"
              value={accountData.authentication_key}
              tooltip={getLearnMoreTooltip("authentication_key")}
            />
          )}
          <ContentRow
            titleKey="fields.keyType"
            value={keyTypeValue}
            tooltip={getLearnMoreTooltip("key_type")}
          />
          <ContentRow
            titleKey="fields.publicKey"
            value={publicKeyValue}
            tooltip={getLearnMoreTooltip("public_key")}
          />
        </ContentBox>
      </Box>
    );
  }

  let objectInfo = null;
  if (objectData) {
    const objData = objectData.data as {
      owner: string;
      allow_ungated_transfer: boolean;
    };
    objectInfo = (
      <Box
        sx={{
          marginBottom: 3,
        }}
      >
        <ContentBox>
          <ContentRow
            titleKey="fields.owner"
            value={<HashButton hash={objData.owner} type={HashType.ACCOUNT} />}
            tooltip={getLearnMoreTooltip("owner")}
          />
          <ContentRow
            titleKey="fields.transferrable"
            value={objData.allow_ungated_transfer ? "Yes" : "No"}
            tooltip={getLearnMoreTooltip("allow_ungated_transfer")}
          />
        </ContentBox>
      </Box>
    );
  }

  let objectRefsInfo = null;
  if (objectData) {
    objectRefsInfo = (
      <Box
        sx={{
          marginBottom: 3,
        }}
      >
        <Typography
          variant="subtitle1"
          sx={{
            fontWeight: 600,
            mb: 1,
            color: theme.palette.text.primary,
          }}
        >
          Object Capabilities
        </Typography>
        <ContentBox>
          {refsLoading ? (
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
              }}
            >
              <CircularProgress size={16} />
              <Typography
                variant="body2"
                sx={{
                  color: "text.secondary",
                }}
              >
                {t("accountUi.scanningCreation")}
              </Typography>
            </Box>
          ) : objectRefs ? (
            <>
              <ContentRow
                titleKey="fields.transferRef"
                value={
                  <RefChip
                    label={
                      objectRefs.hasTransferRef
                        ? t("accountUi.exists")
                        : t("accountUi.notCreated")
                    }
                    exists={objectRefs.hasTransferRef}
                  />
                }
                tooltip={getLearnMoreTooltip("transfer_ref")}
              />
              <ContentRow
                titleKey="fields.deleteRef"
                value={
                  <RefChip
                    label={
                      objectRefs.hasDeleteRef
                        ? t("accountUi.exists")
                        : t("accountUi.notCreated")
                    }
                    exists={objectRefs.hasDeleteRef}
                  />
                }
                tooltip={getLearnMoreTooltip("delete_ref")}
              />
              <ContentRow
                titleKey="fields.extendRef"
                value={
                  <RefChip
                    label={
                      objectRefs.hasExtendRef
                        ? t("accountUi.exists")
                        : t("accountUi.notCreated")
                    }
                    exists={objectRefs.hasExtendRef}
                  />
                }
                tooltip={getLearnMoreTooltip("extend_ref")}
              />
              {objectRefs.creationTransactionVersion !== null && (
                <ContentRow
                  titleKey="fields.creationTransaction"
                  value={
                    <HashButton
                      hash={String(objectRefs.creationTransactionVersion)}
                      type={HashType.TRANSACTION}
                    />
                  }
                  tooltip={getLearnMoreTooltip("creation_transaction")}
                />
              )}
            </>
          ) : refsError ? (
            <Typography variant="body2" color="error">
              Failed to load object capabilities.{" "}
              <Link
                component="button"
                variant="body2"
                onClick={() => {
                  void refetchObjectRefs();
                }}
                sx={{verticalAlign: "baseline"}}
              >
                {t("common.tryAgain")}
              </Link>
            </Typography>
          ) : (
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
              }}
            >
              Unable to determine object capabilities
            </Typography>
          )}
        </ContentBox>
      </Box>
    );
  }

  return (
    <>
      {accountInfo}
      {objectInfo}
      {objectRefsInfo}
    </>
  );
}
