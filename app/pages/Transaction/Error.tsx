import {
  ErrorOutlineOutlined as ErrorOutline,
  Refresh as RefreshIcon,
} from "@mui/icons-material";
import {Box, Button, Stack, Typography, useTheme} from "@mui/material";
import {type ResponseError, ResponseErrorType} from "../../api/client";
import ContentBox from "../../components/IndividualPageContent/ContentBox";
import {useTranslation} from "../../i18n";
import NetworkNotFoundNotice from "../Account/Components/NetworkNotFoundNotice";

type ErrorProps = {
  error: ResponseError;
  txnHashOrVersion: string;
  onRetry?: () => void;
};

export default function TransactionError({
  error,
  txnHashOrVersion,
  onRetry,
}: ErrorProps) {
  const theme = useTheme();
  const {t} = useTranslation();

  if (error.type === ResponseErrorType.NOT_FOUND) {
    return (
      <Stack spacing={2}>
        <ContentBox>
          <Stack
            direction="row"
            spacing={2}
            sx={{
              alignItems: "flex-start",
            }}
          >
            <ErrorOutline
              sx={{
                color: theme.palette.error.main,
                fontSize: 28,
                mt: 0.5,
              }}
            />
            <Stack spacing={1} sx={{flex: 1}}>
              <Typography variant="h6" color="error">
                {t("notFound.transactionTitle")}
              </Typography>
              <Typography
                variant="body1"
                sx={{
                  color: "text.secondary",
                }}
              >
                {error.message && `${error.message} `}
                {t("notFound.transactionBody", {id: txnHashOrVersion})}
              </Typography>
            </Stack>
          </Stack>
        </ContentBox>
        <NetworkNotFoundNotice />
      </Stack>
    );
  } else {
    return (
      <ContentBox>
        <Stack
          direction="row"
          spacing={2}
          sx={{
            alignItems: "flex-start",
          }}
        >
          <ErrorOutline
            sx={{
              color: theme.palette.error.main,
              fontSize: 28,
              mt: 0.5,
            }}
          />
          <Stack spacing={1.5} sx={{flex: 1}}>
            <Typography variant="h6" color="error">
              {t("notFound.transactionLoad")}
            </Typography>
            <Typography
              variant="body1"
              sx={{
                color: "text.secondary",
              }}
            >
              {t("notFound.transactionLoadBody", {id: txnHashOrVersion})}
              <br />
              {error.message}
              <br />
              <br />
              {t("common.tryAgainLater")}
            </Typography>
            {onRetry && (
              <Box>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<RefreshIcon />}
                  onClick={onRetry}
                >
                  {t("common.tryAgain")}
                </Button>
              </Box>
            )}
          </Stack>
        </Stack>
      </ContentBox>
    );
  }
}
