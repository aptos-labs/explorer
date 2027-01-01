import ErrorOutline from "@mui/icons-material/ErrorOutlineOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";
import {Box, Button, Stack, Typography, useTheme} from "@mui/material";
import type React from "react";
import {useTranslation} from "../../i18n";
import Surface from "./Surface";

export interface ErrorStateProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  extra?: React.ReactNode;
}

/**
 * Unified error presentation card with optional Retry action and secondary
 * recovery content (such as network-switch actions).
 */
export default function ErrorState({
  title,
  description,
  onRetry,
  retryLabel,
  extra,
}: ErrorStateProps) {
  const theme = useTheme();
  const {t} = useTranslation();

  return (
    <Stack spacing={2}>
      <Surface padding="md" role="alert">
        <Stack direction="row" spacing={2} sx={{alignItems: "flex-start"}}>
          <ErrorOutline
            sx={{
              color: theme.palette.error.main,
              fontSize: 24,
              mt: 0.25,
              flexShrink: 0,
            }}
          />
          <Stack spacing={1} sx={{flex: 1, minWidth: 0}}>
            <Typography variant="h6" color="error">
              {title}
            </Typography>
            {description && (
              <Typography variant="body2" sx={{color: "text.secondary"}}>
                {description}
              </Typography>
            )}
            {onRetry && (
              <Box sx={{pt: 0.5}}>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<RefreshIcon />}
                  onClick={onRetry}
                >
                  {retryLabel ?? t("common.tryAgain")}
                </Button>
              </Box>
            )}
          </Stack>
        </Stack>
      </Surface>
      {extra}
    </Stack>
  );
}
