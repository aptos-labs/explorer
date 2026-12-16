import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import Button from "@mui/material/Button";
import {LOCALE_META, useTranslation} from "../i18n";

function BackButton(handleClick: () => void, label: string, isRtl: boolean) {
  return (
    <Button
      color="primary"
      variant="text"
      onClick={handleClick}
      sx={{
        mb: 2,
        p: 0,
        "& .MuiButton-startIcon": {
          marginInlineEnd: 0.75,
          marginLeft: 0,
          marginRight: 0,
        },
        "&:hover": {
          background: "transparent",
        },
      }}
      startIcon={isRtl ? <ArrowForwardRoundedIcon /> : <ArrowBackRoundedIcon />}
    >
      {label}
    </Button>
  );
}

export default function GoBack() {
  const {t, locale} = useTranslation();
  const isRtl = LOCALE_META[locale].dir === "rtl";
  if (
    typeof window !== "undefined" &&
    window.history.state &&
    typeof window.history.state.idx === "number" &&
    window.history.state.idx > 0
  ) {
    return BackButton(
      () => {
        window.history.back();
      },
      t("common.back"),
      isRtl,
    );
  } else {
    return null;
  }
}
