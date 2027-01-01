import {Alert, CircularProgress, Stack, Typography} from "@mui/material";
import Box from "@mui/material/Box";
import useFunctionFilter, {
  type FunctionFilterParams,
} from "../../api/hooks/useFunctionFilter";
import useGetUserTransactionVersions, {
  useGetUserTransactionsByFunctionCount,
  useGetUserTransactionVersionsByFunction,
} from "../../api/hooks/useGetUserTransactionVersions";
import PageNumberPagination, {
  useCurrentPage,
} from "../../components/PageNumberPagination";
import {useTranslation} from "../../i18n";
import FunctionFilter from "./Components/FunctionFilter";
import {UserTransactionsTable} from "./TransactionsTable";

const LIMIT = 20;
const NUM_PAGES = 100;

/** Shared by User Transactions and All Transactions when a function filter is active. */
export function FilteredUserTransactionsByFunction({
  functionFilter,
}: {
  functionFilter: FunctionFilterParams;
}) {
  const {t, formatInteger} = useTranslation();
  const currentPage = useCurrentPage();
  const offset = (currentPage - 1) * LIMIT;
  const isFirstPage = offset === 0;

  // On page 1, fetch the top matching versions directly in one query instead of
  // firing an extra anchor query and re-querying once startVersion resolves.
  const startVersion = useGetUserTransactionVersions(1, undefined, undefined, {
    enabled: !isFirstPage,
  })[0];
  const txnCount = useGetUserTransactionsByFunctionCount(functionFilter);
  const {versions, isLoading, isError} =
    useGetUserTransactionVersionsByFunction(
      LIMIT,
      functionFilter,
      isFirstPage ? undefined : startVersion,
      isFirstPage ? undefined : offset,
      {enabled: isFirstPage || startVersion !== undefined},
    );

  const numPages =
    txnCount !== undefined ? Math.max(1, Math.ceil(txnCount / LIMIT)) : 1;

  if (isLoading) {
    return (
      <Box sx={{display: "flex", justifyContent: "center", py: 4}}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (isError) {
    return <Alert severity="error">{t("filter.loadError")}</Alert>;
  }

  if (versions.length === 0) {
    return (
      <Box sx={{py: 4, textAlign: "center"}}>
        <Typography
          sx={{
            color: "text.secondary",
          }}
        >
          {t("filter.noResults")}
        </Typography>
      </Box>
    );
  }

  return (
    <Stack spacing={2}>
      {txnCount !== undefined && (
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
          }}
        >
          {txnCount === 1
            ? t("filter.matchingOne", {count: formatInteger(txnCount)})
            : t("filter.matchingMany", {count: formatInteger(txnCount)})}
        </Typography>
      )}
      <Box sx={{width: "auto", overflowX: "auto"}}>
        <UserTransactionsTable versions={versions} />
      </Box>
      {numPages > 1 && (
        <PageNumberPagination currentPage={currentPage} numPages={numPages} />
      )}
    </Stack>
  );
}

function UnfilteredUserTransactions() {
  const currentPage = useCurrentPage();
  const offset = (currentPage - 1) * LIMIT;
  const isFirstPage = offset === 0;

  // Page 1 needs only one TOP_USER_TRANSACTIONS_QUERY; deeper pages anchor on
  // the latest version before querying their offset so page 1 doesn't fire 3x.
  const startVersion = useGetUserTransactionVersions(1, undefined, undefined, {
    enabled: !isFirstPage,
  })[0];
  const versions = useGetUserTransactionVersions(
    LIMIT,
    isFirstPage ? undefined : startVersion,
    isFirstPage ? undefined : offset,
    {enabled: isFirstPage || startVersion !== undefined},
  );

  return (
    <Stack spacing={2}>
      <Box sx={{width: "auto", overflowX: "auto"}}>
        <UserTransactionsTable versions={versions} />
      </Box>
      <PageNumberPagination currentPage={currentPage} numPages={NUM_PAGES} />
    </Stack>
  );
}

export default function UserTransactions() {
  const {
    functionFilter,
    handleFunctionFilterChange,
    clearFunctionFilter,
    isFilterActive,
  } = useFunctionFilter();

  return (
    <Stack spacing={2}>
      <FunctionFilter
        value={functionFilter}
        onChange={handleFunctionFilterChange}
        onClear={clearFunctionFilter}
        isFilterActive={isFilterActive}
      />
      {isFilterActive ? (
        <FilteredUserTransactionsByFunction functionFilter={functionFilter} />
      ) : (
        <UnfilteredUserTransactions />
      )}
    </Stack>
  );
}
