import {type ResponseError, ResponseErrorType} from "../../api/client";
import {ErrorState} from "../../components/ui";
import {useTranslation} from "../../i18n";
import NetworkNotFoundNotice from "../Account/Components/NetworkNotFoundNotice";

type ErrorProps = {
  error: ResponseError;
  height: string;
  onRetry?: () => void;
};

export default function BlockError({error, height, onRetry}: ErrorProps) {
  const {t, formatIntegerString} = useTranslation();

  if (error.type === ResponseErrorType.NOT_FOUND) {
    return (
      <ErrorState
        title={t("notFound.blockTitle")}
        description={
          <>
            {error.message && `${error.message} `}
            {t("notFound.blockBody", {
              height: formatIntegerString(height),
            })}
          </>
        }
        extra={<NetworkNotFoundNotice />}
      />
    );
  }

  return (
    <ErrorState
      title={t("notFound.blockLoad")}
      description={
        <>
          {t("notFound.blockLoadBody", {
            height: formatIntegerString(height),
          })}
          <br />
          {error.message}
          <br />
          <br />
          {t("common.tryAgainLater")}
        </>
      }
      onRetry={onRetry}
    />
  );
}
