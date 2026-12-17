import CloseOutlinedIcon from "@mui/icons-material/CloseOutlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import {IconButton, Stack, useTheme} from "@mui/material";
import Box from "@mui/material/Box";
import Modal from "@mui/material/Modal";
import type * as React from "react";
import {useState} from "react";
import {useTranslation} from "../../i18n";
import TooltipTypography from "../TooltipTypography";

type TableTooltipProps = {
  children: React.ReactNode;
  title?: React.ReactNode;
  titleKey?: string;
};

export default function TableTooltip({
  children,
  title,
  titleKey,
}: TableTooltipProps) {
  const theme = useTheme();
  const {t} = useTranslation();
  const [open, setOpen] = useState(false);
  const displayTitle = titleKey ? t(titleKey) : title;

  const handleOpen = () => setOpen(true);
  const handleClose = () => setOpen(false);

  const infoLabel =
    typeof displayTitle === "string" && displayTitle.trim()
      ? displayTitle
      : t("common.learnMore");

  return (
    <>
      <IconButton
        aria-label={infoLabel}
        onClick={handleOpen}
        sx={{padding: 0.5}}
      >
        <InfoOutlinedIcon sx={{fontSize: 15, color: "inherit"}} />
      </IconButton>
      <Modal open={open} onClose={handleClose}>
        <Box
          sx={{
            position: "absolute" as const,
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            width: {xs: 300, md: 400, lg: 500},
            boxShadow: 24,
          }}
        >
          <Box
            sx={{
              bgcolor:
                theme.palette.mode === "dark"
                  ? theme.palette.neutralShade.lighter
                  : theme.palette.neutralShade.darker,
              borderRadius: "10px 10px 0 0",
              paddingX: 3,
              paddingTop: 2,
              paddingBottom: 2,
            }}
          >
            <Stack
              direction="row"
              sx={{
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <TooltipTypography variant="h6">{displayTitle}</TooltipTypography>
              <IconButton
                aria-label={t("common.close")}
                onClick={handleClose}
                sx={{padding: 0.5}}
              >
                <CloseOutlinedIcon color="secondary" />
              </IconButton>
            </Stack>
          </Box>
          <Box
            sx={{
              bgcolor: "background.paper",
              borderRadius: "0 0 10px 10px",
              paddingX: 3,
              paddingTop: 2,
              paddingBottom: 3,
            }}
          >
            {children}
          </Box>
        </Box>
      </Modal>
    </>
  );
}
