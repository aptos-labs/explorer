import {Box} from "@mui/material";
import type React from "react";
import {useTranslation} from "../../i18n";
import EmptyState from "../ui/EmptyState";

type EmptyTabContentProps = {
  message?: React.ReactNode;
};

export default function EmptyTabContent({message}: EmptyTabContentProps) {
  const {t} = useTranslation();
  return (
    <Box sx={{marginTop: 3, marginBottom: 3}}>
      <EmptyState title={message ?? t("common.noDataFound")} />
    </Box>
  );
}
