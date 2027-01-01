import {Table, TableHead, TableRow} from "@mui/material";
import {
  useGetValidatorSet,
  type Validator,
} from "../../api/hooks/useGetValidatorSet";
import HashButton, {HashType} from "../../components/HashButton";
import {getFormattedBalanceStr} from "../../components/IndividualPageContent/ContentValue/CurrencyValue";
import GeneralTableBody from "../../components/Table/GeneralTableBody";
import GeneralTableCell from "../../components/Table/GeneralTableCell";
import GeneralTableHeaderCell from "../../components/Table/GeneralTableHeaderCell";
import GeneralTableRow from "../../components/Table/GeneralTableRow";
import {useTranslation} from "../../i18n";
import {assertNever} from "../../utils";
import {ValidatorsLoading} from "./ValidatorsLoading";

type ValidatorCellProps = {
  validator: Validator;
};

function ValidatorIndexCell({validator}: ValidatorCellProps) {
  return (
    <GeneralTableCell sx={{textAlign: "left"}}>
      {validator.config.validator_index}
    </GeneralTableCell>
  );
}

function ValidatorAddrCell({validator}: ValidatorCellProps) {
  return (
    <GeneralTableCell sx={{textAlign: "left"}}>
      <HashButton
        hash={validator.addr}
        type={HashType.ACCOUNT}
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
        3,
        locale,
      )}
    </GeneralTableCell>
  );
}

function ConsensusPKCell({validator}: ValidatorCellProps) {
  return (
    <GeneralTableCell>
      <HashButton
        hash={validator.config.consensus_pubkey}
        type={HashType.OTHERS}
        sx={{display: "flex", justifyContent: "flex-end"}}
      />
    </GeneralTableCell>
  );
}

function FullnodeAddrCell({validator}: ValidatorCellProps) {
  return (
    <GeneralTableCell>
      <HashButton
        hash={validator.config.fullnode_addresses}
        type={HashType.OTHERS}
        sx={{display: "flex", justifyContent: "flex-end"}}
      />
    </GeneralTableCell>
  );
}

function NetworkAddrCell({validator}: ValidatorCellProps) {
  return (
    <GeneralTableCell>
      <HashButton
        hash={validator.config.network_addresses}
        type={HashType.OTHERS}
        sx={{display: "flex", justifyContent: "flex-end"}}
      />
    </GeneralTableCell>
  );
}

const ValidatorCells = Object.freeze({
  idx: ValidatorIndexCell,
  addr: ValidatorAddrCell,
  votingPower: VotingPowerCell,
  consensusPK: ConsensusPKCell,
  fullnodeAddr: FullnodeAddrCell,
  networkAddr: NetworkAddrCell,
});

type Column = keyof typeof ValidatorCells;

const DEFAULT_COLUMNS: Column[] = [
  "idx",
  "addr",
  "votingPower",
  "consensusPK",
  "fullnodeAddr",
  "networkAddr",
];

type ValidatorRowProps = {
  validator: Validator;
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

type ValidatorHeaderCellProps = {
  column: Column;
};

function ValidatorHeaderCell({column}: ValidatorHeaderCellProps) {
  switch (column) {
    case "idx":
      return <GeneralTableHeaderCell headerKey="table.hash" />;
    case "addr":
      return <GeneralTableHeaderCell headerKey="table.address" />;
    case "votingPower":
      return (
        <GeneralTableHeaderCell headerKey="table.votingPower" textAlignRight />
      );
    case "consensusPK":
      return (
        <GeneralTableHeaderCell
          headerKey="table.consensusPubkey"
          textAlignRight
        />
      );
    case "fullnodeAddr":
      return (
        <GeneralTableHeaderCell
          headerKey="table.fullnodeAddress"
          textAlignRight
        />
      );
    case "networkAddr":
      return (
        <GeneralTableHeaderCell
          headerKey="table.networkAddress"
          textAlignRight
        />
      );
    default:
      return assertNever(column);
  }
}

export function ValidatorsTable() {
  const {t} = useTranslation();
  const {activeValidators, isLoading} = useGetValidatorSet();

  if (isLoading) {
    return <ValidatorsLoading />;
  }

  const validatorsCopy: Validator[] = JSON.parse(
    JSON.stringify(activeValidators),
  );

  const validatorsInOrder = validatorsCopy.sort(
    (validator1, validator2) =>
      parseInt(validator2.voting_power, 10) -
      parseInt(validator1.voting_power, 10),
  );

  return (
    <Table aria-label={t("common.validatorsAria")} data-entity-type="validator">
      <TableHead>
        <TableRow>
          {DEFAULT_COLUMNS.map((column) => (
            <ValidatorHeaderCell key={column} column={column} />
          ))}
        </TableRow>
      </TableHead>
      <GeneralTableBody>
        {validatorsInOrder.map((validator: Validator) => {
          return (
            <ValidatorRow
              key={validator.addr}
              validator={validator}
              columns={DEFAULT_COLUMNS}
            />
          );
        })}
      </GeneralTableBody>
    </Table>
  );
}
