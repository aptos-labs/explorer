import {AccountBalanceWalletOutlined as AccountBalanceWalletOutlinedIcon} from "@mui/icons-material";
import {Avatar, Button, Typography, useTheme} from "@mui/material";
import type React from "react";
import {type JSX, useState} from "react";
import {useWallet} from "../context/wallet-adapter";
import {useTranslation} from "../i18n";
import {getSubtleSurfaceBg, radii} from "../themes/tokens";
import WalletMenu from "./WalletMenu";

function truncateAddress(address?: string) {
  if (!address) return;
  return `${address.slice(0, 6)}...${address.slice(-5)}`;
}

type WalletButtonProps = {
  handleModalOpen: () => void;
  handleNavigate?: () => void;
};

export default function WalletButton({
  handleModalOpen,
  handleNavigate,
}: WalletButtonProps): JSX.Element {
  const theme = useTheme();
  const {connected, account, wallet} = useWallet();
  const {t} = useTranslation();

  const [popoverAnchor, setPopoverAnchor] = useState<HTMLButtonElement | null>(
    null,
  );
  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    setPopoverAnchor(event.currentTarget);
  };

  const handlePopoverClose = () => {
    setPopoverAnchor(null);
  };

  const onConnectWalletClick = () => {
    handlePopoverClose();
    handleModalOpen();
  };

  return (
    <>
      <Button
        size="small"
        variant="outlined"
        onClick={connected ? handleClick : onConnectWalletClick}
        className="wallet-button"
        sx={{
          height: 34,
          px: 1.5,
          borderRadius: `${radii.sm}px`,
          border: `1px solid ${theme.palette.lineShade.main}`,
          backgroundColor: getSubtleSurfaceBg(theme.palette.mode),
          color: theme.palette.text.primary,
          fontSize: "0.8125rem",
          fontWeight: 500,
          textTransform: "none",
          "&:hover": {
            borderColor: theme.palette.primary.main,
            backgroundColor: theme.palette.action.hover,
          },
        }}
      >
        {connected ? (
          <>
            <Avatar
              alt={wallet?.name}
              src={wallet?.icon}
              sx={{width: 18, height: 18}}
            />
            <Typography
              noWrap
              sx={{
                ml: 1,
                fontSize: "0.8125rem",
                fontWeight: 500,
              }}
            >
              {account?.ansName ||
                truncateAddress(account?.address?.toString()) ||
                t("common.unknown")}
            </Typography>
          </>
        ) : (
          <>
            <AccountBalanceWalletOutlinedIcon
              sx={{marginRight: 0.75, fontSize: 16}}
            />
            <Typography noWrap sx={{fontSize: "0.8125rem", fontWeight: 500}}>
              {t("wallet.connect")}
            </Typography>
          </>
        )}
      </Button>
      <WalletMenu
        popoverAnchor={popoverAnchor}
        handlePopoverClose={handlePopoverClose}
        handleNavigate={handleNavigate}
      />
    </>
  );
}
