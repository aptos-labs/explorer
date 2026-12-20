import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import {useLocation} from "@tanstack/react-router";
import {useGetInMainnet} from "../../api/hooks/useGetInMainnet";
import {useTranslation} from "../../i18n";
import {Link} from "../../routing";

function NavButton({
  to,
  title,
  label,
}: {
  to: string;
  title: string;
  label: string;
}) {
  const location = useLocation();
  const isActive =
    location.pathname === to || location.pathname.startsWith(`${to}/`);

  return (
    <Button
      component={Link}
      to={to}
      variant="nav"
      title={title}
      aria-current={isActive ? "page" : undefined}
      sx={{
        color: isActive ? "text.primary" : "text.secondary",
        fontSize: "0.875rem",
        fontWeight: isActive ? 500 : 400,
        minWidth: 0,
        px: {lg: 0.85, xl: 1.15},
        py: 0.75,
        whiteSpace: "nowrap",
        textDecoration: "none",
        position: "relative",
        "&::after": isActive
          ? {
              content: '""',
              position: "absolute",
              left: 8,
              right: 8,
              bottom: 0,
              height: "2px",
              backgroundColor: "primary.main",
              borderRadius: "1px",
            }
          : undefined,
      }}
    >
      {label}
    </Button>
  );
}

export default function Nav() {
  const inMainnet = useGetInMainnet();
  const {t} = useTranslation();

  return (
    <Box
      component="nav"
      aria-label={t("chrome.navAriaLabel")}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: {lg: 0.5, xl: 1.25},
        flexShrink: 0,
        minWidth: 0,
        mr: {lg: 1.5, xl: 2.5},
      }}
    >
      <NavButton
        to="/transactions"
        title={t("chrome.nav.transactionsTitle")}
        label={t("chrome.nav.transactions")}
      />
      {inMainnet && (
        <NavButton
          to="/analytics"
          title={t("chrome.nav.analyticsTitle")}
          label={t("chrome.nav.analytics")}
        />
      )}
      <NavButton
        to="/validators"
        title={t("chrome.nav.validatorsTitle")}
        label={t("chrome.nav.validators")}
      />
      <NavButton
        to="/blocks"
        title={t("chrome.nav.blocksTitle")}
        label={t("chrome.nav.blocks")}
      />
      <NavButton
        to="/coins"
        title={t("chrome.nav.coinsTitle")}
        label={t("chrome.nav.coins")}
      />
      <NavButton
        to="/releases"
        title={t("chrome.nav.releasesTitle")}
        label={t("chrome.nav.releases")}
      />
    </Box>
  );
}
