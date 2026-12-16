import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import {
  Box,
  IconButton,
  Link,
  Stack,
  Tooltip,
  type TooltipProps,
  Typography,
  useTheme,
} from "@mui/material";
import type React from "react";
import {useTranslation} from "../i18n";

interface StyledTooltipProps extends TooltipProps {
  title: NonNullable<React.ReactNode>;
}

export default function StyledTooltip({
  children,
  title,
  ...props
}: StyledTooltipProps) {
  const theme = useTheme();
  return (
    <Tooltip
      title={
        <Box
          sx={{
            fontSize: 13,
            fontFamily: theme.typography.fontFamily,
            padding: 0.5,
          }}
        >
          {title}
        </Box>
      }
      {...props}
    >
      {children}
    </Tooltip>
  );
}

type StyledLearnMoreTooltipProps = {
  text: string;
  link?: string;
  linkToText?: boolean;
};

// TODO: unify learn more tooltip component
export function StyledLearnMoreTooltip({
  text,
  link,
  linkToText,
}: StyledLearnMoreTooltipProps) {
  const theme = useTheme();
  const {t} = useTranslation();
  return (
    <StyledTooltip
      placement="bottom-start"
      title={
        <Stack
          sx={{
            alignItems: "flex-end",
          }}
        >
          {linkToText ? (
            <Link
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              color="inherit"
              sx={{
                alignSelf: "flex-end",
              }}
            >
              {text}
            </Link>
          ) : (
            <>
              <Typography variant="inherit">{text}</Typography>
              {link && (
                <Link
                  href={link}
                  color="inherit"
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={{
                    alignSelf: "flex-end",
                  }}
                >
                  {t("common.learnMore")}
                </Link>
              )}
            </>
          )}
        </Stack>
      }
    >
      <IconButton
        size="small"
        aria-label={t("common.learnMore")}
        sx={{
          p: 0.25,
          color: theme.palette.text.secondary,
          verticalAlign: "middle",
        }}
      >
        <InfoOutlinedIcon sx={{fontSize: 15}} />
      </IconButton>
    </StyledTooltip>
  );
}
