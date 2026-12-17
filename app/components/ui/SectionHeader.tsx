import {Box, Stack, Typography, type TypographyProps} from "@mui/material";
import type React from "react";

export interface SectionHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  headingLevel?: "h1" | "h2" | "h3";
  variant?: TypographyProps["variant"];
}

/**
 * Standardized header row for pages and sections with optional badge,
 * subtitle, and right-aligned actions slot.
 */
export default function SectionHeader({
  title,
  subtitle,
  badge,
  actions,
  headingLevel = "h2",
  variant,
}: SectionHeaderProps) {
  const resolvedVariant =
    variant ??
    (headingLevel === "h1" ? "h3" : headingLevel === "h2" ? "h5" : "h6");

  return (
    <Stack
      direction={{xs: "column", sm: "row"}}
      spacing={1.5}
      sx={{
        alignItems: {xs: "flex-start", sm: "center"},
        justifyContent: "space-between",
        mb: 2,
      }}
    >
      <Box sx={{minWidth: 0}}>
        <Stack
          direction="row"
          spacing={1.25}
          useFlexGap
          sx={{alignItems: "center", flexWrap: "wrap"}}
        >
          <Typography variant={resolvedVariant} component={headingLevel}>
            {title}
          </Typography>
          {badge}
        </Stack>
        {subtitle && (
          <Typography variant="body2" sx={{color: "text.secondary", mt: 0.5}}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {actions && (
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{alignItems: "center", flexWrap: "wrap", flexShrink: 0}}
        >
          {actions}
        </Stack>
      )}
    </Stack>
  );
}
