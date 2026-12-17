import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorOutlinedIcon from "@mui/icons-material/ErrorOutlined";
import PriorityHighOutlinedIcon from "@mui/icons-material/PriorityHighOutlined";
import {Box} from "@mui/material";
import {memo} from "react";
import {useTranslation} from "../i18n";
import StatusBadge from "./ui/StatusBadge";

type TransactionStatusProps = {
  success: boolean;
};

// Extracted static styles
const tableStatusStyle = {display: "flex", alignItems: "center"} as const;
const iconStyle = {fontSize: "inherit"} as const;

export const TransactionStatus = memo(function TransactionStatus({
  success,
}: TransactionStatusProps) {
  const {t} = useTranslation();

  return success ? (
    <StatusBadge
      tone="success"
      label={t("txn.status.success")}
      icon={
        <CheckCircleIcon
          fontSize="small"
          titleAccess={t("txn.status.executedSuccessfully")}
          sx={{fontSize: "1rem"}}
        />
      }
    />
  ) : (
    <StatusBadge
      tone="error"
      label={t("txn.status.fail")}
      icon={
        <ErrorOutlinedIcon
          fontSize="small"
          titleAccess={t("txn.status.failedToExecute")}
          sx={{fontSize: "1rem"}}
        />
      }
    />
  );
});

// Memoized since rendered many times in transaction tables
export const TableTransactionStatus = memo(function TableTransactionStatus({
  success,
}: TransactionStatusProps) {
  const {t} = useTranslation();
  return success ? null : (
    <Box sx={tableStatusStyle}>
      <PriorityHighOutlinedIcon
        sx={iconStyle}
        color="error"
        titleAccess={t("txn.status.failedToExecute")}
      />
    </Box>
  );
});
