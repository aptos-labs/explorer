import {Divider, ListItemIcon, ListItemText, useTheme} from "@mui/material";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import {useLocation} from "@tanstack/react-router";
import type React from "react";
import {useState} from "react";
import {useGetInMainnet} from "../../api/hooks/useGetInMainnet";
import CloseIcon from "../../assets/svg/icon_close.svg?react";
import IconDark from "../../assets/svg/icon_dark.svg?react";
import HamburgerIcon from "../../assets/svg/icon_hamburger.svg?react";
import IconLight from "../../assets/svg/icon_light.svg?react";
import {useColorMode} from "../../context/color-mode";
import {useWallet} from "../../context/wallet-adapter";
import {useNetworkName} from "../../global-config";
import {useTranslation} from "../../i18n";
import {useNavigate} from "../../routing";
import {sortPetraFirst} from "../../utils";
import {WalletConnector} from "../WalletConnector";
import {LanguageOverflowMenuItem} from "./LanguageSelect";

/**
 * Compact header menu: below `lg` (CSS), and at `lg+` when translated desktop
 * chrome does not fit the toolbar (`visible={true}`). Mirrors inline `Nav`
 * links, User Guide, Settings, language, the theme toggle, and the wallet
 * connector. On every viewport the toolbar already shows `NetworkSelect` and
 * `LanguageSelect` (globe + short locale code). When the desktop toolbar fits,
 * it also shows Help, Settings, `ColorModeToggleButton`, `Nav`, and
 * `WalletConnector` inline.
 *
 * Pass `visible={undefined}` (default) so CSS owns `{xs:block, lg:none}` and
 * SSR cannot flash the hamburger on wide viewports. Pass `true` only when
 * `useCompactHeader` reports desktop toolbar overflow.
 *
 * Previously named `NavMobile`, then `HeaderOverflowMenu` when it briefly
 * rendered on all viewports as a preferences drop-down.
 */
export default function HeaderOverflowMenu({visible}: {visible?: boolean}) {
  const [menuAnchorEl, setMenuAnchorEl] = useState<null | HTMLElement>(null);
  const theme = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const networkName = useNetworkName();
  const inMainnet = useGetInMainnet();
  const {account} = useWallet();
  const {toggleColorMode} = useColorMode();
  const {t} = useTranslation();
  const menuOpen = Boolean(menuAnchorEl);
  const isDark = theme.palette.mode === "dark";

  const isRouteActive = (to: string) =>
    location.pathname === to || location.pathname.startsWith(`${to}/`);

  const handleIconClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setMenuAnchorEl(event.currentTarget);
  };
  const handleMenuClose = () => {
    setMenuAnchorEl(null);
  };

  const handleCloseAndNavigate = (to: string) => {
    setMenuAnchorEl(null);
    navigate({to});
  };

  const handleToggleColorMode = () => {
    toggleColorMode();
    setMenuAnchorEl(null);
  };

  return (
    <Box
      sx={{
        display:
          visible === undefined
            ? {xs: "block", lg: "none"}
            : visible
              ? "block"
              : "none",
        flexShrink: 0,
      }}
    >
      <IconButton
        id="header-overflow-menu-button"
        aria-label={t("chrome.overflowMenuAriaLabel")}
        aria-controls={menuOpen ? "header-overflow-menu" : undefined}
        aria-haspopup="true"
        aria-expanded={menuOpen ? "true" : undefined}
        size="large"
        onClick={handleIconClick}
        sx={{
          color: "inherit",
          touchAction: "manipulation",
          width: 48,
          height: 48,
          overflow: "hidden",
          "& svg": {
            pointerEvents: "none",
            width: 24,
            height: 24,
            display: "block",
          },
          "&[aria-expanded=true]": {opacity: "0.7"},
        }}
      >
        {menuOpen ? (
          <CloseIcon width={24} height={24} aria-hidden="true" />
        ) : (
          <HamburgerIcon width={24} height={24} aria-hidden="true" />
        )}
      </IconButton>
      <Menu
        id="header-overflow-menu"
        anchorEl={menuAnchorEl}
        open={menuOpen}
        onClose={handleMenuClose}
        disableScrollLock
        disableAutoFocusItem
        disableRestoreFocus
        marginThreshold={12}
        anchorOrigin={{vertical: "bottom", horizontal: "right"}}
        transformOrigin={{vertical: "top", horizontal: "right"}}
        slotProps={{
          list: {
            "aria-labelledby": "header-overflow-menu-button",
            sx: {
              minWidth: 240,
              py: 1,
            },
          },
          paper: {
            sx: {
              maxHeight: "min(552px, calc(100dvh - 96px))",
              overflowY: "auto",
              WebkitOverflowScrolling: "touch",
            },
          },
        }}
      >
        {[
          {to: "/transactions", label: t("chrome.nav.transactions")},
          ...(inMainnet
            ? [{to: "/analytics", label: t("chrome.nav.analytics")}]
            : []),
          {to: "/validators", label: t("chrome.nav.validators")},
          {to: "/blocks", label: t("chrome.nav.blocks")},
          {to: "/coins", label: t("chrome.nav.coins")},
          {to: "/releases", label: t("chrome.nav.releases")},
          {to: "/guide", label: t("chrome.nav.guide")},
          {to: "/settings", label: t("chrome.nav.settings")},
        ].map((item) => {
          const active = isRouteActive(item.to);
          return (
            <MenuItem
              key={item.to}
              selected={active}
              aria-current={active ? "page" : undefined}
              onClick={() => handleCloseAndNavigate(item.to)}
              sx={{fontWeight: active ? 600 : undefined}}
            >
              {item.label}
            </MenuItem>
          );
        })}
        <LanguageOverflowMenuItem onPicked={handleMenuClose} />
        <MenuItem
          onClick={handleToggleColorMode}
          aria-label={
            isDark ? t("chrome.switchToLight") : t("chrome.switchToDark")
          }
        >
          <ListItemIcon
            sx={{minWidth: "1.75rem", color: theme.palette.text.primary}}
          >
            {isDark ? (
              <IconLight width={16} height={16} />
            ) : (
              <IconDark width={16} height={16} />
            )}
          </ListItemIcon>
          <ListItemText>
            {isDark ? t("chrome.switchToLight") : t("chrome.switchToDark")}
          </ListItemText>
        </MenuItem>
        <Divider />
        <Box component="li" role="none" sx={{px: 2, py: 1, listStyle: "none"}}>
          <WalletConnector
            networkSupport={networkName}
            handleNavigate={() =>
              navigate({to: `/account/${account?.address}`})
            }
            sortAvailableWallets={sortPetraFirst}
            sortInstallableWallets={sortPetraFirst}
            modalMaxWidth="sm"
          />
        </Box>
      </Menu>
    </Box>
  );
}
