import LockRoundedIcon from "@mui/icons-material/LockRounded";
import {
  alpha,
  Box,
  Chip,
  Link,
  Stack,
  Typography,
  useTheme,
} from "@mui/material";
import {memo} from "react";
import type {Types} from "~/types/aptos";
import {type TFunction, useTranslation} from "../i18n";
import {getSemanticColors} from "../themes/colors/aptosBrandColors";
import {assertNever} from "../utils";
import {
  AIP_137_URL,
  getTransactionPostQuantumInfo,
  type PostQuantumSignatureInfo,
  type PostQuantumSignerRole,
} from "../utils/postQuantumSignature";
import StyledTooltip from "./StyledTooltip";

function formatSignerRole(role: PostQuantumSignerRole, t: TFunction): string {
  switch (role) {
    case "sender":
      return t("txn.postQuantum.roleSender");
    case "secondary_signer":
      return t("txn.postQuantum.roleSecondarySigner");
    case "fee_payer":
      return t("txn.postQuantum.roleFeePayer");
    default:
      return assertNever(role);
  }
}

function formatSignerRoles(
  roles: PostQuantumSignerRole[],
  t: TFunction,
): string {
  return roles.map((role) => formatSignerRole(role, t)).join(", ");
}

function includesSlhDsaAip137(info: PostQuantumSignatureInfo): boolean {
  return info.schemes.includes("SLH-DSA-SHA2-128s");
}

function PostQuantumTooltipContent({info}: {info: PostQuantumSignatureInfo}) {
  const {t} = useTranslation();
  const schemes = info.schemes.join(", ");
  const showAip137 = includesSlhDsaAip137(info);

  return (
    <Stack spacing={0.5} sx={{maxWidth: 300}}>
      <Stack direction="row" spacing={0.5} sx={{alignItems: "center"}}>
        <LockRoundedIcon sx={{fontSize: 15}} aria-hidden />
        <Typography
          variant="subtitle2"
          sx={{fontWeight: 700, color: "inherit"}}
        >
          {t("txn.postQuantum.title")}
        </Typography>
      </Stack>
      <Typography variant="body2" sx={{whiteSpace: "normal", color: "inherit"}}>
        {t(
          showAip137
            ? "txn.postQuantum.descriptionAip137"
            : "txn.postQuantum.description",
          {schemes},
        )}
      </Typography>
      {!info.allSignersPostQuantum && info.signerRoles.length > 0 ? (
        <Typography
          variant="caption"
          sx={{whiteSpace: "normal", color: "inherit", opacity: 0.9}}
        >
          {t("txn.postQuantum.partialNote", {
            roles: formatSignerRoles(info.signerRoles, t),
          })}
        </Typography>
      ) : null}
      {showAip137 ? (
        <Link
          href={AIP_137_URL}
          target="_blank"
          rel="noopener noreferrer"
          color="inherit"
          underline="always"
          onClick={(e) => e.stopPropagation()}
          sx={{
            display: "inline-block",
            mt: 0.25,
            fontWeight: 600,
            alignSelf: "flex-start",
          }}
        >
          {t("txn.postQuantum.learnMoreAip137")}
        </Link>
      ) : null}
    </Stack>
  );
}

export type PostQuantumBadgeVariant = "compact" | "title" | "inline";

export type PostQuantumBadgeProps = {
  info: PostQuantumSignatureInfo;
  variant?: PostQuantumBadgeVariant;
  /** When `variant="title"`, include the scheme name(s) in the label (default true). */
  showScheme?: boolean;
};

export const PostQuantumBadge = memo(function PostQuantumBadge({
  info,
  variant = "title",
  showScheme = true,
}: PostQuantumBadgeProps) {
  const theme = useTheme();
  const {t} = useTranslation();
  const semanticColors = getSemanticColors(theme.palette.mode);
  const accent = semanticColors.status.success;
  const isDark = theme.palette.mode === "dark";
  const schemes = info.schemes.join(", ");
  const ariaLabel = t("txn.postQuantum.ariaLabel", {schemes});

  if (variant === "compact") {
    return (
      <StyledTooltip
        arrow
        placement="top"
        title={<PostQuantumTooltipContent info={info} />}
      >
        <Box
          component="span"
          role="img"
          aria-label={ariaLabel}
          data-testid="pq-signature-badge"
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 0.35,
            px: 0.75,
            py: 0.2,
            borderRadius: "9999px",
            fontSize: "0.7rem",
            fontWeight: 700,
            letterSpacing: "0.02em",
            lineHeight: 1.2,
            whiteSpace: "nowrap",
            flexShrink: 0,
            color: accent,
            backgroundColor: alpha(accent, isDark ? 0.14 : 0.1),
            border: `1px solid ${alpha(accent, 0.45)}`,
            cursor: "help",
          }}
        >
          <LockRoundedIcon sx={{fontSize: 12}} aria-hidden />
          <Box component="span">{t("txn.postQuantum.compactChip")}</Box>
        </Box>
      </StyledTooltip>
    );
  }

  const label =
    variant === "title" && showScheme
      ? t("txn.postQuantum.chipWithScheme", {schemes})
      : t("txn.postQuantum.chip");

  return (
    <StyledTooltip
      arrow
      placement="top"
      title={<PostQuantumTooltipContent info={info} />}
    >
      <Chip
        icon={
          <LockRoundedIcon sx={{fontSize: variant === "inline" ? 14 : 16}} />
        }
        label={label}
        size={variant === "inline" ? "small" : "medium"}
        aria-label={ariaLabel}
        data-testid="pq-signature-badge"
        sx={{
          fontWeight: 600,
          color: accent,
          backgroundColor: alpha(accent, isDark ? 0.14 : 0.1),
          border: `1px solid ${alpha(accent, 0.45)}`,
          "& .MuiChip-icon": {
            color: "inherit",
          },
          cursor: "help",
        }}
      />
    </StyledTooltip>
  );
});

export type PostQuantumTransactionBadgeProps = {
  transaction: Types.Transaction;
  variant?: PostQuantumBadgeVariant;
  showScheme?: boolean;
};

export const PostQuantumTransactionBadge = memo(
  function PostQuantumTransactionBadge({
    transaction,
    variant = "compact",
    showScheme = true,
  }: PostQuantumTransactionBadgeProps) {
    const info = getTransactionPostQuantumInfo(transaction);
    if (!info) {
      return null;
    }
    return (
      <PostQuantumBadge info={info} variant={variant} showScheme={showScheme} />
    );
  },
);

export function PostQuantumSignatureBanner({
  info,
}: {
  info: PostQuantumSignatureInfo;
}) {
  const theme = useTheme();
  const {t} = useTranslation();
  const semanticColors = getSemanticColors(theme.palette.mode);
  const accent = semanticColors.status.success;
  const isDark = theme.palette.mode === "dark";
  const schemes = info.schemes.join(", ");
  const showAip137 = includesSlhDsaAip137(info);

  return (
    <Box
      data-testid="pq-signature-banner"
      sx={{
        display: "flex",
        alignItems: "flex-start",
        gap: 1.25,
        px: 2,
        py: 1.5,
        backgroundColor: alpha(accent, isDark ? 0.12 : 0.08),
        borderBottom: `1px solid ${alpha(accent, 0.3)}`,
      }}
    >
      <LockRoundedIcon
        sx={{fontSize: 20, color: accent, mt: 0.15, flexShrink: 0}}
        aria-hidden
      />
      <Stack spacing={0.5} sx={{minWidth: 0}}>
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{alignItems: "center", flexWrap: "wrap"}}
        >
          <Typography variant="subtitle2" sx={{fontWeight: 700, color: accent}}>
            {t("txn.postQuantum.title")}
          </Typography>
          {info.schemes.map((scheme) => (
            <Chip
              key={scheme}
              label={scheme}
              size="small"
              sx={{
                height: 22,
                fontSize: "0.75rem",
                fontWeight: 600,
                color: accent,
                backgroundColor: alpha(accent, isDark ? 0.18 : 0.12),
                border: `1px solid ${alpha(accent, 0.4)}`,
              }}
            />
          ))}
        </Stack>
        <Typography variant="body2" sx={{color: "text.primary"}}>
          {t(
            showAip137
              ? "txn.postQuantum.descriptionAip137"
              : "txn.postQuantum.description",
            {schemes},
          )}
          {showAip137 ? (
            <>
              {" "}
              <Link
                href={AIP_137_URL}
                target="_blank"
                rel="noopener noreferrer"
                sx={{fontWeight: 600, whiteSpace: "nowrap"}}
              >
                {t("txn.postQuantum.learnMoreAip137")}
              </Link>
            </>
          ) : null}
        </Typography>
        {!info.allSignersPostQuantum && info.signerRoles.length > 0 ? (
          <Typography variant="caption" sx={{color: "text.secondary"}}>
            {t("txn.postQuantum.partialNote", {
              roles: formatSignerRoles(info.signerRoles, t),
            })}
          </Typography>
        ) : null}
      </Stack>
    </Box>
  );
}
