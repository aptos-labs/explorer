import {Box, Stack, Typography} from "@mui/material";
import type React from "react";
import Surface from "./Surface";

export interface EmptyStateProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}

/**
 * Centered architectural empty state used across list views and tabs when a
 * query or filter returns zero rows.
 */
export default function EmptyState({
  title,
  description,
  icon,
  action,
}: EmptyStateProps) {
  return (
    <Surface variant="subtle" padding="lg" sx={{textAlign: "center"}}>
      <Stack
        spacing={1.25}
        sx={{alignItems: "center", maxWidth: 440, mx: "auto"}}
      >
        {icon && (
          <Box sx={{color: "text.secondary", display: "flex"}}>{icon}</Box>
        )}
        <Typography
          variant="body1"
          sx={{fontWeight: 600, color: "text.primary"}}
        >
          {title}
        </Typography>
        {description && (
          <Typography variant="body2" sx={{color: "text.secondary"}}>
            {description}
          </Typography>
        )}
        {action && <Box sx={{pt: 0.5}}>{action}</Box>}
      </Stack>
    </Surface>
  );
}
