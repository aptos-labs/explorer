import {Stack, Typography, useTheme} from "@mui/material";
import type React from "react";
import {type BadgeTone, getBadgeToneColors, radii} from "../../themes/tokens";

export interface StatusBadgeProps {
  label: React.ReactNode;
  tone?: BadgeTone;
  icon?: React.ReactNode;
  size?: "sm" | "md";
}

/**
 * Semantic pill badge grounded in WCAG-tested Aptos brand status tokens.
 * Uses `width: "fit-content"` so translated labels never clip.
 */
export default function StatusBadge({
  label,
  tone = "neutral",
  icon,
  size = "md",
}: StatusBadgeProps) {
  const theme = useTheme();
  const colors = getBadgeToneColors(theme, tone);

  return (
    <Stack
      component="span"
      direction="row"
      spacing={0.75}
      sx={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "fit-content",
        px: size === "sm" ? 1 : 1.5,
        py: size === "sm" ? 0.25 : 0.5,
        borderRadius: `${radii.pill}px`,
        border: `1px solid ${colors.borderColor}`,
        backgroundColor: colors.backgroundColor,
        color: colors.color,
        whiteSpace: "nowrap",
      }}
    >
      {icon}
      <Typography
        component="span"
        variant="body2"
        sx={{
          fontSize: size === "sm" ? "0.75rem" : "0.8125rem",
          fontWeight: 600,
          lineHeight: 1.2,
          color: "inherit",
        }}
      >
        {label}
      </Typography>
    </Stack>
  );
}
