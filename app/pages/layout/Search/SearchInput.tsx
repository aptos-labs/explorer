import ClearIcon from "@mui/icons-material/Clear";
import SearchIcon from "@mui/icons-material/Search";
import {
  type AutocompleteRenderInputParams,
  Box,
  CircularProgress,
  IconButton,
  InputAdornment,
  TextField,
} from "@mui/material";
import type React from "react";
import {useTranslation} from "../../../i18n";
import {radii} from "../../../themes/tokens";
import {fontFamilyMono} from "../../../themes/typography";
import SearchHelperText from "./SearchHelperText";
import {SEARCH_ICON_COLOR, SEARCH_INPUT_FONT_SIZE} from "./searchConstants";

interface SearchInputProps extends AutocompleteRenderInputParams {
  loading?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  hasValue?: boolean;
  onClear?: () => void;
}

export default function SearchInput({
  loading,
  inputRef,
  hasValue,
  onClear,
  ...params
}: SearchInputProps) {
  const {t} = useTranslation();

  const mergeInputRef = (node: HTMLInputElement | null) => {
    const autocompleteRef = (
      params.slotProps?.htmlInput as
        | {ref?: React.Ref<HTMLInputElement>}
        | undefined
    )?.ref;
    if (typeof autocompleteRef === "function") {
      autocompleteRef(node);
    } else if (autocompleteRef && "current" in autocompleteRef) {
      (
        autocompleteRef as React.MutableRefObject<HTMLInputElement | null>
      ).current = node;
    }
    if (typeof inputRef === "function") {
      inputRef(node);
    } else if (inputRef && "current" in inputRef) {
      (inputRef as React.MutableRefObject<HTMLInputElement | null>).current =
        node;
    }
  };

  return (
    <form
      style={{width: "100%"}}
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <TextField
        {...params}
        inputRef={mergeInputRef}
        slotProps={{
          ...params.slotProps,
          formHelperText: {component: "div"},
          input: {
            ...params.slotProps.input,
            sx: {
              fontSize: SEARCH_INPUT_FONT_SIZE,
              lineHeight: SEARCH_INPUT_FONT_SIZE,
            },
            "aria-label": t("search.ariaLabel"),
            startAdornment: (
              <InputAdornment
                position="start"
                sx={{ml: 0.5, marginTop: "0!important"}}
              >
                <SearchIcon fontSize="large" color={SEARCH_ICON_COLOR} />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end">
                {loading && <CircularProgress size={20} />}
                {!loading && !hasValue && (
                  <Box
                    component="kbd"
                    aria-hidden="true"
                    sx={{
                      display: {xs: "none", sm: "inline-flex"},
                      alignItems: "center",
                      justifyContent: "center",
                      minWidth: 24,
                      height: 24,
                      px: 0.75,
                      fontFamily: fontFamilyMono,
                      fontSize: "0.75rem",
                      color: "text.secondary",
                      border: 1,
                      borderColor: "divider",
                      borderRadius: `${radii.xs}px`,
                      userSelect: "none",
                    }}
                  >
                    /
                  </Box>
                )}
                {hasValue && onClear && (
                  <IconButton
                    size="small"
                    onClick={onClear}
                    aria-label={t("filter.clear", {
                      name: t("search.ariaLabel"),
                    })}
                    edge="end"
                    sx={{ml: loading ? 0.5 : 0}}
                  >
                    <ClearIcon fontSize="small" />
                  </IconButton>
                )}
              </InputAdornment>
            ),
          },
        }}
        placeholder={t("search.placeholder")}
        helperText={<SearchHelperText />}
        fullWidth
        sx={{
          "& .MuiOutlinedInput-root": {
            borderRadius: `${radii.md}px`,
            backgroundColor: "background.paper",
          },
        }}
      />
    </form>
  );
}
