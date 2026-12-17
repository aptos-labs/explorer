import {type ResponseError, ResponseErrorType} from "../../api/client";
import {ErrorState} from "../../components/ui";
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
  const {t} = useTranslation();

  if (error.type === ResponseErrorType.NOT_FOUND) {
    return (
      <ErrorState
        title={t("notFound.transactionTitle")}
        description={
          <>
            {error.message && `${error.message} `}
            {t("notFound.transactionBody", {id: txnHashOrVersion})}
          </>
        }
        extra={<NetworkNotFoundNotice />}
      />
    );
  }

  return (
    <ErrorState
      title={t("notFound.transactionLoad")}
      description={
        <>
          {t("notFound.transactionLoadBody", {id: txnHashOrVersion})}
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
