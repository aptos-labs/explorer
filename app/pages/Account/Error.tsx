import type React from "react";
import {type ResponseError, ResponseErrorType} from "../../api/client";
import {ErrorState} from "../../components/ui";
import {useTranslation} from "../../i18n";

type ErrorProps = {
  error: ResponseError;
  address?: string;
  /** When set, replaces the default title for NOT_FOUND errors */
  notFoundTitle?: string;
  /** When set, replaces the default body for NOT_FOUND errors */
  notFoundMessage?: React.ReactNode;
};

export default function AccountError({
  error,
  address,
  notFoundTitle,
  notFoundMessage,
}: ErrorProps) {
  const {t} = useTranslation();

  const renderErrorContent = (title: string, message: React.ReactNode) => (
    <ErrorState title={title} description={message} />
  );

  switch (error.type) {
    case ResponseErrorType.NOT_FOUND:
      return renderErrorContent(
        notFoundTitle ?? t("notFound.accountTitle"),
        notFoundMessage ?? error.message ?? null,
      );
    case ResponseErrorType.INVALID_INPUT:
      return renderErrorContent(
        t("errors.invalidInput"),
        <>
          {t("errors.typeAndMessage", {
            type: error.type,
            message: error.message ?? "",
          })}
        </>,
      );
    case ResponseErrorType.UNHANDLED:
      if (address) {
        return renderErrorContent(
          t("notFound.accountLoad"),
          <>
            {t("notFound.accountLoadBody", {
              type: error.type,
              address,
            })}
            <br />
            {error.message}
            <br />
            <br />
            {t("common.tryAgainLater")}
          </>,
        );
      } else {
        return renderErrorContent(
          t("errors.somethingWentWrong"),
          <>
            {error.message || t("errors.unexpected")}
            <br />
            <br />
            {t("common.tryAgainLater")}
          </>,
        );
      }
    case ResponseErrorType.TOO_MANY_REQUESTS:
      return renderErrorContent(
        t("errors.tooManyRequests"),
        <>{t("errors.tooManyRequests5min")}</>,
      );
  }
}
