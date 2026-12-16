import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import {
  alpha,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from "@mui/material";
import {defaultNetworkName} from "../constants";
import {useNetworkSelector} from "../global-config";
import {useLocalnetDetection} from "../hooks/useLocalnetDetection";
import {InlineMarkup, useTranslation} from "../i18n";
import {brandColors} from "../themes/colors/aptosBrandColors";
import {fontFamilyMono} from "../themes/typography";

export default function LocalnetUnavailableModal() {
  const [networkName, setNetworkName] = useNetworkSelector();
  const {t} = useTranslation();
  // Only check for localnet availability when local network is explicitly selected
  // This prevents prompting users about local device connections unless they choose localnet
  const {isAvailable, isChecked} = useLocalnetDetection({
    enabled: networkName === "local",
  });

  // Show modal when on localnet, initial check is done, and it's not running
  const showModal = networkName === "local" && isChecked && !isAvailable;

  const handleSwitchToMainnet = () => {
    setNetworkName(defaultNetworkName);
    // Update URL as well
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("network", defaultNetworkName);
      window.history.replaceState({}, "", url.toString());
    }
  };

  if (!showModal) return null;

  return (
    <Dialog
      open={showModal}
      maxWidth="sm"
      fullWidth
      slotProps={{
        backdrop: {
          sx: {
            backgroundColor: alpha(brandColors.black, 0.8),
            backdropFilter: "blur(4px)",
          },
        },
      }}
    >
      <DialogTitle sx={{display: "flex", alignItems: "center", gap: 1}}>
        <WarningAmberIcon color="warning" />
        {t("network.unavailableTitle")}
      </DialogTitle>
      <DialogContent>
        <Box sx={{mb: 2}}>
          <Typography variant="body1" gutterBottom>
            <InlineMarkup text={t("network.unavailableBody")} />
          </Typography>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mt: 2,
            }}
          >
            {t("network.unavailableHint")}
          </Typography>
          <Box
            component="pre"
            sx={{
              mt: 1,
              p: 2,
              bgcolor: "action.hover",
              borderRadius: 1,
              overflow: "auto",
              fontFamily: fontFamilyMono,
              fontSize: "0.875rem",
            }}
          >
            aptos node run-local-testnet --with-indexer-api
          </Box>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mt: 2,
            }}
          >
            {t("network.unavailableSwitch")}
          </Typography>
        </Box>
      </DialogContent>
      <DialogActions sx={{px: 3, pb: 2}}>
        <Button onClick={handleSwitchToMainnet} variant="contained">
          {t("network.switchToMainnet")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
