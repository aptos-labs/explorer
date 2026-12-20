import IconButton from "@mui/material/IconButton";
import {useTheme} from "@mui/material/styles";
import IconDark from "../../assets/svg/icon_dark.svg?react";
import IconLight from "../../assets/svg/icon_light.svg?react";
import {useColorMode} from "../../context/color-mode";
import {useTranslation} from "../../i18n";
import {getHeaderControlSx} from "../../themes/tokens";

export default function ColorModeToggleButton() {
  const theme = useTheme();
  const {toggleColorMode} = useColorMode();
  const {t} = useTranslation();
  const isDark = theme.palette.mode === "dark";

  return (
    <IconButton
      onClick={toggleColorMode}
      aria-label={isDark ? t("chrome.switchToLight") : t("chrome.switchToDark")}
      sx={{
        ...getHeaderControlSx(theme),
        width: 34,
        height: 34,
        flexShrink: 0,
      }}
    >
      {isDark ? (
        <IconDark width={17} height={17} />
      ) : (
        <IconLight width={17} height={17} />
      )}
    </IconButton>
  );
}
