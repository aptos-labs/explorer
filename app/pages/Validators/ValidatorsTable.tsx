import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import {
  Box,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableHead,
  TableRow,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type React from "react";
import {useState} from "react";
import {
  useGetValidators,
  type ValidatorData,
} from "../../api/hooks/useGetValidators";
import HashButton, {HashType} from "../../components/HashButton";
import {getFormattedBalanceStr} from "../../components/IndividualPageContent/ContentValue/CurrencyValue";
import GeneralTableBody from "../../components/Table/GeneralTableBody";
import GeneralTableCell from "../../components/Table/GeneralTableCell";
import GeneralTableHeaderCell from "../../components/Table/GeneralTableHeaderCell";
import GeneralTableRow from "../../components/Table/GeneralTableRow";
import {useTranslation} from "../../i18n";
import {assertNever} from "../../utils";
import LastEpochPerformanceTooltip from "./Components/LastEpochPerformanceTooltip";
import RewardsPerformanceTooltip from "./Components/RewardsPerformanceTooltip";
import {ValidatorsLoading} from "./ValidatorsLoading";

function getSortedValidators(
  validators: ValidatorData[],
  column: Column,
  direction: "desc" | "asc",
  filterZeroVotingPower = true,
) {
  const validatorsCopy: ValidatorData[] = JSON.parse(
    JSON.stringify(validators),
  );
  let filteredValidators = validatorsCopy;
  if (filterZeroVotingPower) {
    filteredValidators = validatorsCopy.filter((validator) => {
      return Number(validator.voting_power) !== 0;
    });
  }
  const orderedValidators = getValidatorsOrderedBy(filteredValidators, column);

  return direction === "desc" ? orderedValidators : orderedValidators.reverse();
}

function getValidatorsOrderedBy(
  validatorsCopy: ValidatorData[],
  column: Column,
) {
  switch (column) {
    case "votingPower":
      return validatorsCopy.sort(
        (validator1, validator2) =>
          parseInt(validator2.voting_power, 10) -
          parseInt(validator1.voting_power, 10),
      );
    case "rewardsPerf":
      return validatorsCopy.sort(
        (validator1, validator2) =>
          (validator2.rewards_growth ?? 0) - (validator1.rewards_growth ?? 0),
      );
    case "lastEpochPerf":
      return validatorsCopy.sort(
        (validator1, validator2) =>
          parseInt(validator2.last_epoch_performance ?? "", 10) -
          parseInt(validator1.last_epoch_performance ?? "", 10),
      );
    case "location":
      return validatorsCopy.sort((validator1, validator2) =>
        (validator1.location_stats?.city ?? "zz").localeCompare(
          validator2.location_stats?.city ?? "zz",
        ),
      );
    default:
      return validatorsCopy;
  }
}

type SortableHeaderCellProps = {
  header?: string;
  headerKey?: string;
  column: Column;
  direction?: "desc" | "asc";
  setDirection?: (dir: "desc" | "asc") => void;
  setSortColumn: (col: Column) => void;
  tooltip?: React.ReactNode;
  isTableTooltip?: boolean;
};

function SortableHeaderCell({
  header,
  headerKey,
  column,
  direction,
  setDirection,
  setSortColumn,
  tooltip,
  isTableTooltip,
}: SortableHeaderCellProps) {
  return (
    <GeneralTableHeaderCell
      header={header}
      headerKey={headerKey}
      textAlignRight
      sortable
      direction={direction}
      selectAndSetDirection={(dir) => {
        setSortColumn(column);
        if (setDirection) {
          setDirection(dir);
        }
      }}
      tooltip={tooltip}
      isTableTooltip={isTableTooltip}
    />
  );
}

type ValidatorHeaderCellProps = {
  column: Column;
  direction?: "desc" | "asc";
  setDirection?: (dir: "desc" | "asc") => void;
  setSortColumn: (col: Column) => void;
};

function ValidatorHeaderCell({
  column,
  direction,
  setDirection,
  setSortColumn,
}: ValidatorHeaderCellProps) {
  switch (column) {
    case "addr":
      return <GeneralTableHeaderCell headerKey="table.stakingPoolAddress" />;
    case "operatorAddr":
      return <GeneralTableHeaderCell headerKey="table.operatorAddress" />;
    case "votingPower":
      return (
        <SortableHeaderCell
          headerKey="table.votingPower"
          column={column}
          direction={direction}
          setDirection={setDirection}
          setSortColumn={setSortColumn}
        />
      );
    case "rewardsPerf":
      return (
        <SortableHeaderCell
          headerKey="table.rewardsPerf"
          column={column}
          direction={direction}
          setDirection={setDirection}
          setSortColumn={setSortColumn}
          tooltip={<RewardsPerformanceTooltip />}
        />
      );
    case "lastEpochPerf":
      return (
        <SortableHeaderCell
          headerKey="table.lastEpochPerf"
          column={column}
          direction={direction}
          setDirection={setDirection}
          setSortColumn={setSortColumn}
          tooltip={<LastEpochPerformanceTooltip />}
        />
      );
    case "location":
      return (
        <SortableHeaderCell
          headerKey="table.location"
          column={column}
          direction={direction}
          setDirection={setDirection}
          setSortColumn={setSortColumn}
        />
      );
    default:
      return assertNever(column);
  }
}

type ValidatorCellProps = {
  validator: ValidatorData;
};

export function ValidatorAddrCell({validator}: ValidatorCellProps) {
  return (
    <GeneralTableCell sx={{textAlign: "left"}}>
      <HashButton
        hash={validator.owner_address}
        type={HashType.ACCOUNT}
        resolveName={false}
      />
    </GeneralTableCell>
  );
}

export function OperatorAddrCell({validator}: ValidatorCellProps) {
  return (
    <GeneralTableCell sx={{textAlign: "left"}}>
      <HashButton
        hash={validator.operator_address}
        type={HashType.ACCOUNT}
        isValidator
        resolveName={false}
      />
    </GeneralTableCell>
  );
}

function VotingPowerCell({validator}: ValidatorCellProps) {
  const {locale} = useTranslation();
  return (
    <GeneralTableCell sx={{textAlign: "right"}}>
      {getFormattedBalanceStr(
        validator.voting_power.toString(),
        undefined,
        0,
        locale,
      )}
    </GeneralTableCell>
  );
}

export function RewardsPerformanceCell({validator}: ValidatorCellProps) {
  const {formatNumber} = useTranslation();
  return (
    <GeneralTableCell sx={{textAlign: "left", paddingRight: 5}}>
      {validator.rewards_growth === undefined ? null : (
        <Stack
          direction="row"
          spacing={1}
          sx={{
            alignItems: "center",
            justifyContent: "flex-end",
          }}
        >
          <Box>
            {`${formatNumber(validator.rewards_growth, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })} %`}
          </Box>
        </Stack>
      )}
    </GeneralTableCell>
  );
}

function LastEpochPerformanceCell({validator}: ValidatorCellProps) {
  return (
    <GeneralTableCell sx={{textAlign: "right", paddingRight: 5}}>
      {validator.last_epoch_performance}
    </GeneralTableCell>
  );
}

function LocationCell({validator}: ValidatorCellProps) {
  return (
    <GeneralTableCell sx={{textAlign: "right"}}>
      {validator.location_stats?.city && validator.location_stats?.country
        ? `${validator.location_stats?.city}, ${validator.location_stats?.country}`
        : "-"}
    </GeneralTableCell>
  );
}

const ValidatorCells = Object.freeze({
  addr: ValidatorAddrCell,
  operatorAddr: OperatorAddrCell,
  votingPower: VotingPowerCell,
  rewardsPerf: RewardsPerformanceCell,
  lastEpochPerf: LastEpochPerformanceCell,
  location: LocationCell,
});

// Mobile card component for validators
function ValidatorCard({validator}: {validator: ValidatorData}) {
  const theme = useTheme();
  const {t, locale, formatNumber} = useTranslation();

  const location =
    validator.location_stats?.city && validator.location_stats?.country
      ? `${validator.location_stats.city}, ${validator.location_stats.country}`
      : null;

  return (
    <Paper
      sx={{
        px: 2,
        py: 1.5,
        mb: 1,
        backgroundColor: theme.palette.background.paper,
        borderRadius: 2,
      }}
    >
      {/* Pool Address */}
      <Box sx={{mb: 1}}>
        <Typography
          variant="caption"
          sx={{color: "text.secondary", fontWeight: 500, display: "block"}}
        >
          {t("table.stakingPoolAddress")}
        </Typography>
        <HashButton hash={validator.owner_address} type={HashType.ACCOUNT} />
      </Box>
      {/* Operator Address */}
      <Box sx={{mb: 1.5}}>
        <Typography
          variant="caption"
          sx={{color: "text.secondary", fontWeight: 500, display: "block"}}
        >
          {t("table.operatorAddress")}
        </Typography>
        <HashButton
          hash={validator.operator_address}
          type={HashType.ACCOUNT}
          isValidator
        />
      </Box>
      {/* Stats */}
      <Stack
        direction="row"
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 1,
        }}
      >
        <Box>
          <Typography variant="caption" sx={{color: "text.secondary"}}>
            {t("table.votingPower")}
          </Typography>
          <Typography sx={{fontSize: "0.85rem", fontWeight: 600}}>
            {getFormattedBalanceStr(
              validator.voting_power.toString(),
              undefined,
              0,
              locale,
            )}
          </Typography>
        </Box>
        <Box sx={{textAlign: "center"}}>
          <Typography variant="caption" sx={{color: "text.secondary"}}>
            {t("table.rewardsPerf")}
          </Typography>
          <Typography sx={{fontSize: "0.85rem", fontWeight: 600}}>
            {validator.rewards_growth !== undefined
              ? `${formatNumber(validator.rewards_growth, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}%`
              : "-"}
          </Typography>
        </Box>
        <Box sx={{textAlign: "center"}}>
          <Typography variant="caption" sx={{color: "text.secondary"}}>
            {t("table.lastEpochPerf")}
          </Typography>
          <Typography sx={{fontSize: "0.85rem", fontWeight: 600}}>
            {validator.last_epoch_performance ?? "-"}
          </Typography>
        </Box>
        {location && (
          <Box sx={{textAlign: "right"}}>
            <Typography variant="caption" sx={{color: "text.secondary"}}>
              {t("table.location")}
            </Typography>
            <Typography sx={{fontSize: "0.85rem"}}>{location}</Typography>
          </Box>
        )}
      </Stack>
    </Paper>
  );
}

type Column = keyof typeof ValidatorCells;

const DEFAULT_COLUMNS: Column[] = [
  "addr",
  "operatorAddr",
  "votingPower",
  "rewardsPerf",
  "lastEpochPerf",
  "location",
];

type ValidatorRowProps = {
  validator: ValidatorData;
  columns: Column[];
};

function ValidatorRow({validator, columns}: ValidatorRowProps) {
  return (
    <GeneralTableRow>
      {columns.map((column) => {
        const Cell = ValidatorCells[column];
        return <Cell key={column} validator={validator} />;
      })}
    </GeneralTableRow>
  );
}

export function ValidatorsTable() {
  const {t} = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const {validators, isLoading} = useGetValidators();

  const [sortColumn, setSortColumn] = useState<Column>("votingPower");
  const [sortDirection, setSortDirection] = useState<"desc" | "asc">("desc");

  if (isLoading) {
    return <ValidatorsLoading />;
  }
  const sortedValidators = getSortedValidators(
    validators,
    sortColumn,
    sortDirection,
  );

  const columns = DEFAULT_COLUMNS;

  if (sortedValidators.length === 0) {
    return (
      <Paper
        variant="outlined"
        sx={{px: 3, py: 4, textAlign: "center", borderRadius: 2}}
      >
        <Typography color="text.secondary">
          {t("common.noValidatorsFound")}
        </Typography>
      </Paper>
    );
  }

  // Mobile card view
  if (isMobile) {
    const mobileSortOptions: Array<{value: Column; label: string}> = [
      {value: "votingPower", label: t("table.votingPower")},
      {value: "rewardsPerf", label: t("table.rewardsPerf")},
      {value: "lastEpochPerf", label: t("table.lastEpochPerf")},
      {value: "location", label: t("table.location")},
    ];
    return (
      <Box>
        <Stack
          direction="row"
          spacing={1}
          sx={{mb: 1.5, alignItems: "center", justifyContent: "flex-end"}}
        >
          <Select
            size="small"
            value={sortColumn}
            onChange={(e) => setSortColumn(e.target.value as Column)}
            inputProps={{"aria-label": t("common.validatorsAria")}}
            sx={{minWidth: 160, fontSize: "0.85rem"}}
          >
            {mobileSortOptions.map((opt) => (
              <MenuItem key={opt.value} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))}
          </Select>
          <IconButton
            size="small"
            onClick={() =>
              setSortDirection((prev) => (prev === "desc" ? "asc" : "desc"))
            }
            aria-label={sortDirection === "desc" ? "Descending" : "Ascending"}
            sx={{
              border: 1,
              borderColor: "divider",
              borderRadius: 1,
            }}
          >
            {sortDirection === "desc" ? (
              <ArrowDownwardIcon fontSize="small" />
            ) : (
              <ArrowUpwardIcon fontSize="small" />
            )}
          </IconButton>
        </Stack>
        {sortedValidators.map((validator: ValidatorData) => (
          <ValidatorCard key={validator.owner_address} validator={validator} />
        ))}
      </Box>
    );
  }

  // Desktop table view
  return (
    <Box sx={{overflowX: "auto"}}>
      <Table
        aria-label={t("common.validatorsAria")}
        data-entity-type="validator"
      >
        <TableHead>
          <TableRow sx={{verticalAlign: "bottom"}}>
            {columns.map((column) => (
              <ValidatorHeaderCell
                key={column}
                column={column}
                direction={sortColumn === column ? sortDirection : undefined}
                setDirection={setSortDirection}
                setSortColumn={setSortColumn}
              />
            ))}
          </TableRow>
        </TableHead>
        <GeneralTableBody>
          {sortedValidators.map((validator: ValidatorData) => {
            return (
              <ValidatorRow
                key={validator.owner_address}
                validator={validator}
                columns={columns}
              />
            );
          })}
        </GeneralTableBody>
      </Table>
    </Box>
  );
}
