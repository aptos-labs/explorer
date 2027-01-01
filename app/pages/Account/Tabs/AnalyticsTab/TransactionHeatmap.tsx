import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import {
  Box,
  Button,
  CircularProgress,
  Fade,
  Grid,
  MenuItem,
  Paper,
  Popper,
  Select,
  type SelectChangeEvent,
  Skeleton,
  Stack,
  Typography,
  useTheme,
} from "@mui/material";
import type React from "react";
import {useCallback, useMemo, useRef, useState} from "react";
import {useGetAccountTransactionHeatmap} from "../../../../api/hooks/useGetAccountTransactionHeatmap";
import {
  EmptyState,
  ErrorState,
  SectionHeader,
  StatTile,
  Surface,
} from "../../../../components/ui";
import {useTranslation} from "../../../../i18n";
import {brandColors} from "../../../../themes/colors/aptosBrandColors";
import {
  getSubtleSurfaceBg,
  monoKicker,
  radii,
  tabularNums,
} from "../../../../themes/tokens";
import {fontFamilyMono} from "../../../../themes/typography";
import {
  buildHeatmapModel,
  formatHeatmapDate,
  getAvailableYears,
  getWeekdayLabels,
  type HeatmapDayCell,
  type HeatmapIntensityLevel,
  type HeatmapLevelBound,
  type HeatmapRange,
} from "./heatmapUtils";
import SamplingNoticeBanner from "./SamplingNoticeBanner";

type TransactionHeatmapProps = {
  address: string;
};

const LIGHT_CELL_PALETTE: Record<
  HeatmapIntensityLevel,
  {bg: string; border: string}
> = {
  0: {bg: "#EBEDF0", border: "rgba(17, 24, 39, 0.08)"},
  1: {bg: "#D4E6F1", border: "rgba(31, 84, 120, 0.18)"},
  2: {bg: "#8BBBD9", border: "rgba(31, 84, 120, 0.24)"},
  3: {bg: "#3B82A6", border: "rgba(31, 84, 120, 0.34)"},
  4: {bg: "#1F5478", border: "rgba(22, 63, 91, 0.48)"},
};

const DARK_CELL_PALETTE: Record<
  HeatmapIntensityLevel,
  {bg: string; border: string}
> = {
  0: {bg: brandColors.coal, border: "rgba(249, 249, 240, 0.08)"},
  1: {bg: "#1E3A4C", border: "rgba(186, 219, 238, 0.20)"},
  2: {bg: "#366680", border: "rgba(186, 219, 238, 0.28)"},
  3: {bg: "#72A6C4", border: "rgba(186, 219, 238, 0.38)"},
  4: {bg: brandColors.babyBlue, border: "rgba(249, 249, 240, 0.45)"},
};

const CELL_GAP_PX = 3;
const CELL_SIZE_DESKTOP_PX = 14;
const CELL_SIZE_MOBILE_PX = 12;

function formatActivityText(
  count: number,
  t: (key: string, params?: Record<string, string | number>) => string,
  formatInteger: (value: number) => string,
): string {
  if (count === 0) return t("accountAnalytics.heatmap.cell.noTxns");
  if (count === 1) {
    return t("accountAnalytics.heatmap.cell.oneTxn", {
      count: formatInteger(1),
    });
  }
  return t("accountAnalytics.heatmap.cell.manyTxns", {
    count: formatInteger(count),
  });
}

function formatStreakText(
  days: number,
  t: (key: string, params?: Record<string, string | number>) => string,
  formatInteger: (value: number) => string,
): string {
  const formatted = formatInteger(days);
  return days === 1
    ? t("accountAnalytics.heatmap.kpi.streakDaysOne", {count: formatted})
    : t("accountAnalytics.heatmap.kpi.streakDaysMany", {count: formatted});
}

function formatLevelBoundTitle(
  bound: HeatmapLevelBound,
  t: (key: string, params?: Record<string, string | number>) => string,
  formatInteger: (value: number) => string,
): string {
  if (bound.level === 0) {
    return t("accountAnalytics.heatmap.legend.levelZero");
  }
  if (bound.min === bound.max) {
    return t("accountAnalytics.heatmap.legend.levelSingle", {
      count: formatInteger(bound.min),
    });
  }
  return t("accountAnalytics.heatmap.legend.levelRange", {
    min: formatInteger(bound.min),
    max: formatInteger(bound.max),
  });
}

export function HeatmapLoadingSkeleton() {
  return (
    <Stack spacing={2.5}>
      <Grid container spacing={2}>
        {[0, 1, 2, 3].map((idx) => (
          <Grid key={idx} size={{xs: 6, md: 3}}>
            <StatTile label="—" value={null} />
          </Grid>
        ))}
      </Grid>
      <Surface padding="md">
        <Stack
          direction={{xs: "column", sm: "row"}}
          spacing={1.5}
          sx={{
            alignItems: {xs: "flex-start", sm: "center"},
            justifyContent: "space-between",
            mb: 2.5,
          }}
        >
          <Stack spacing={0.75}>
            <Skeleton variant="text" width={200} height={28} />
            <Skeleton variant="text" width={260} height={18} />
          </Stack>
          <Skeleton
            variant="rounded"
            width={156}
            height={36}
            sx={{borderRadius: `${radii.sm}px`}}
          />
        </Stack>
        <Skeleton
          variant="rounded"
          width="100%"
          height={152}
          sx={{borderRadius: `${radii.sm}px`}}
        />
        <Stack
          direction="row"
          sx={{justifyContent: "space-between", alignItems: "center", mt: 2}}
        >
          <Skeleton variant="text" width={220} height={18} />
          <Skeleton variant="text" width={132} height={18} />
        </Stack>
      </Surface>
    </Stack>
  );
}

export default function TransactionHeatmap({address}: TransactionHeatmapProps) {
  const theme = useTheme();
  const {t, locale, timestampTimeZone, formatInteger} = useTranslation();
  const [range, setRange] = useState<HeatmapRange>("rolling-365");
  const [selectedCell, setSelectedCell] = useState<HeatmapDayCell | null>(null);
  const [hoveredState, setHoveredState] = useState<{
    cell: HeatmapDayCell;
    anchorEl: HTMLButtonElement;
  } | null>(null);

  const cellRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const {
    data,
    isLoading,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useGetAccountTransactionHeatmap(address);

  const palette =
    theme.palette.mode === "dark" ? DARK_CELL_PALETTE : LIGHT_CELL_PALETTE;

  const availableYears = useMemo(
    () =>
      getAvailableYears(
        data?.transactions ?? [],
        timestampTimeZone,
        Date.now(),
      ),
    [data?.transactions, timestampTimeZone],
  );

  const effectiveRange: HeatmapRange = useMemo(() => {
    if (range === "rolling-365") return range;
    return availableYears.includes(range) ? range : "rolling-365";
  }, [range, availableYears]);

  const model = useMemo(
    () =>
      buildHeatmapModel({
        transactions: data?.transactions ?? [],
        range: effectiveRange,
        timeZone: timestampTimeZone,
        locale,
      }),
    [data?.transactions, effectiveRange, timestampTimeZone, locale],
  );

  const weekdayLabels = useMemo(() => getWeekdayLabels(locale), [locale]);

  const inRangeCellsOrdered = useMemo(
    () => model.weeks.flat().filter((c) => c.inRange),
    [model.weeks],
  );

  const cellIndexByDate = useMemo(() => {
    const map = new Map<string, number>();
    inRangeCellsOrdered.forEach((cell, idx) => {
      map.set(cell.dateKey, idx);
    });
    return map;
  }, [inRangeCellsOrdered]);

  const handleRangeChange = (event: SelectChangeEvent<string>) => {
    const raw = event.target.value;
    setSelectedCell(null);
    setHoveredState(null);
    if (raw === "rolling-365") {
      setRange("rolling-365");
    } else {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed)) {
        setRange(parsed);
      }
    }
  };

  const handleCellKeyDown = useCallback(
    (cell: HeatmapDayCell, event: React.KeyboardEvent<HTMLButtonElement>) => {
      const currentIdx = cellIndexByDate.get(cell.dateKey);
      if (currentIdx === undefined) return;

      let nextIdx: number | null = null;
      switch (event.key) {
        case "ArrowUp":
          nextIdx = currentIdx - 1;
          break;
        case "ArrowDown":
          nextIdx = currentIdx + 1;
          break;
        case "ArrowLeft":
          nextIdx = currentIdx - 7;
          break;
        case "ArrowRight":
          nextIdx = currentIdx + 7;
          break;
        case "Home":
          nextIdx = 0;
          break;
        case "End":
          nextIdx = inRangeCellsOrdered.length - 1;
          break;
        default:
          return;
      }

      event.preventDefault();
      const clamped = Math.min(
        inRangeCellsOrdered.length - 1,
        Math.max(0, nextIdx),
      );
      const targetCell = inRangeCellsOrdered[clamped];
      if (!targetCell) return;
      const targetEl = cellRefs.current.get(targetCell.dateKey);
      targetEl?.focus();
    },
    [cellIndexByDate, inRangeCellsOrdered],
  );

  if (isLoading) {
    return <HeatmapLoadingSkeleton />;
  }

  if (isError) {
    return (
      <ErrorState
        title={t("accountAnalytics.heatmap.errorTitle")}
        description={t("accountAnalytics.heatmap.errorDescription")}
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  const totalFetched = data?.transactions.length ?? 0;
  if (totalFetched === 0) {
    const sampledRawRows = data?.sampledRawRows ?? 0;
    const isSystemOnlySample = sampledRawRows > 0;
    return (
      <EmptyState
        icon={<CalendarMonthOutlinedIcon sx={{fontSize: 32}} />}
        title={t("accountAnalytics.heatmap.emptyTitle")}
        description={
          isSystemOnlySample
            ? t("accountAnalytics.heatmap.systemOnlyDescription", {
                count: formatInteger(sampledRawRows),
              })
            : t("accountAnalytics.heatmap.emptyDescription")
        }
        action={
          hasNextPage ? (
            <Button
              size="small"
              variant="outlined"
              disabled={isFetchingNextPage}
              onClick={() => {
                void fetchNextPage();
              }}
              startIcon={
                isFetchingNextPage ? (
                  <CircularProgress size={14} color="inherit" />
                ) : undefined
              }
              sx={{textTransform: "none"}}
            >
              {isFetchingNextPage
                ? t("accountAnalytics.heatmap.loadingOlderHistory")
                : t("accountAnalytics.heatmap.loadOlderHistory")}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const {summary, weeks, monthLabels, levelBounds} = model;
  const startLabel = formatHeatmapDate(summary.startDateKey, locale, "medium");
  const endLabel = formatHeatmapDate(summary.endDateKey, locale, "medium");

  const peakDayDateLabel = summary.peakDay
    ? formatHeatmapDate(summary.peakDay.dateKey, locale, "medium")
    : null;

  const activeInspectionCell = hoveredState?.cell ?? selectedCell;

  const monthByWeek = new Map<number, string>();
  for (const ml of monthLabels) {
    monthByWeek.set(ml.weekIndex, ml.label);
  }

  return (
    <Stack spacing={2.5}>
      <Grid container spacing={2}>
        <Grid size={{xs: 6, md: 3}}>
          <StatTile
            label={t("accountAnalytics.heatmap.kpi.transactions")}
            value={formatInteger(summary.totalTransactions)}
            tooltip={t("accountAnalytics.heatmap.kpi.transactionsTooltip")}
          />
        </Grid>
        <Grid size={{xs: 6, md: 3}}>
          <StatTile
            label={t("accountAnalytics.heatmap.kpi.activeDays")}
            value={t("accountAnalytics.heatmap.kpi.activeDaysValue", {
              active: formatInteger(summary.activeDays),
              total: formatInteger(summary.totalDays),
            })}
            tooltip={t("accountAnalytics.heatmap.kpi.activeDaysTooltip")}
          />
        </Grid>
        <Grid size={{xs: 6, md: 3}}>
          <StatTile
            label={t("accountAnalytics.heatmap.kpi.peakDay")}
            value={summary.peakDay ? formatInteger(summary.peakDay.count) : "—"}
            tooltip={
              peakDayDateLabel
                ? t("accountAnalytics.heatmap.kpi.peakDayTooltip", {
                    date: peakDayDateLabel,
                  })
                : t("accountAnalytics.heatmap.kpi.peakDayEmptyTooltip")
            }
          />
        </Grid>
        <Grid size={{xs: 6, md: 3}}>
          <StatTile
            label={t("accountAnalytics.heatmap.kpi.longestStreak")}
            value={formatStreakText(summary.longestStreak, t, formatInteger)}
            tooltip={t("accountAnalytics.heatmap.kpi.streakTooltip", {
              current: formatStreakText(
                summary.currentStreak,
                t,
                formatInteger,
              ),
            })}
          />
        </Grid>
      </Grid>

      {data && (
        <SamplingNoticeBanner
          data={data}
          hasMore={Boolean(hasNextPage)}
          isLoadingMore={Boolean(isFetchingNextPage)}
          onLoadMore={() => {
            void fetchNextPage();
          }}
        />
      )}

      <Surface padding="md">
        <SectionHeader
          headingLevel="h3"
          variant="h6"
          title={t("accountAnalytics.heatmap.title")}
          subtitle={
            <Box
              component="span"
              sx={{
                fontFamily: fontFamilyMono,
                fontSize: "0.75rem",
                color: "text.secondary",
              }}
            >
              {t("accountAnalytics.heatmap.subtitle", {
                start: startLabel,
                end: endLabel,
                timeZone: timestampTimeZone,
              })}
            </Box>
          }
          actions={
            <Select
              value={String(effectiveRange)}
              onChange={handleRangeChange}
              size="small"
              inputProps={{
                "aria-label": t("accountAnalytics.heatmap.rangeAriaLabel"),
              }}
              sx={{
                minWidth: 152,
                height: 34,
                fontSize: "0.8125rem",
                fontFamily: fontFamilyMono,
                borderRadius: `${radii.sm}px`,
                backgroundColor: getSubtleSurfaceBg(theme.palette.mode),
              }}
            >
              <MenuItem value="rolling-365">
                {t("accountAnalytics.heatmap.rolling365")}
              </MenuItem>
              {availableYears.map((year) => (
                <MenuItem key={year} value={String(year)}>
                  {String(year)}
                </MenuItem>
              ))}
            </Select>
          }
        />

        <Box
          sx={{
            overflowX: "auto",
            pb: 1,
            pt: 0.5,
            WebkitOverflowScrolling: "touch",
          }}
        >
          <Box
            role="grid"
            aria-label={t("accountAnalytics.heatmap.gridAriaLabel")}
            onMouseLeave={() => setHoveredState(null)}
            sx={{
              display: "grid",
              width: {xs: "max-content", md: "100%"},
              gridTemplateColumns: {
                xs: `auto repeat(${weeks.length}, ${CELL_SIZE_MOBILE_PX}px)`,
                md: `auto repeat(${weeks.length}, minmax(${CELL_SIZE_DESKTOP_PX}px, 1fr))`,
              },
              columnGap: `${CELL_GAP_PX}px`,
              rowGap: `${CELL_GAP_PX}px`,
              alignItems: "center",
            }}
          >
            {/* Top-left corner spacer above weekday labels */}
            <Box sx={{height: 18}} />

            {/* Month labels row */}
            {weeks.map((week, wIdx) => {
              const monthLabel = monthByWeek.get(wIdx);
              return (
                <Box
                  key={week[0]?.dateKey ?? wIdx}
                  sx={{
                    height: 18,
                    position: "relative",
                    width: "100%",
                    overflow: "visible",
                  }}
                >
                  {monthLabel && (
                    <Typography
                      component="span"
                      sx={{
                        ...monoKicker,
                        position: "absolute",
                        insetInlineStart: 0,
                        top: 0,
                        fontSize: "0.65rem",
                        letterSpacing: "0.04em",
                        color: "text.secondary",
                        whiteSpace: "nowrap",
                        pointerEvents: "none",
                      }}
                    >
                      {monthLabel}
                    </Typography>
                  )}
                </Box>
              );
            })}

            {/* 7 rows: Sunday (0) .. Saturday (6) */}
            {[0, 1, 2, 3, 4, 5, 6].map((dow) => {
              const showLabel = dow === 1 || dow === 3 || dow === 5;
              return (
                <Box key={dow} sx={{display: "contents"}} role="row">
                  <Box
                    sx={{
                      paddingInlineEnd: 1,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "flex-end",
                    }}
                  >
                    {showLabel ? (
                      <Typography
                        component="span"
                        sx={{
                          ...monoKicker,
                          fontSize: "0.65rem",
                          letterSpacing: "0.04em",
                          color: "text.secondary",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {weekdayLabels[dow]}
                      </Typography>
                    ) : null}
                  </Box>

                  {weeks.map((week) => {
                    const cell = week[dow];
                    if (!cell.inRange) {
                      return (
                        <Box
                          key={cell.dateKey}
                          aria-hidden="true"
                          sx={{
                            width: "100%",
                            aspectRatio: "1 / 1",
                          }}
                        />
                      );
                    }

                    const swatch = palette[cell.level];
                    const dateText = formatHeatmapDate(
                      cell.dateKey,
                      locale,
                      "full",
                    );
                    const activityText = formatActivityText(
                      cell.count,
                      t,
                      formatInteger,
                    );
                    const ariaLabel = t(
                      "accountAnalytics.heatmap.cell.ariaLabel",
                      {
                        date: dateText,
                        activity: activityText,
                      },
                    );
                    const isSelected = selectedCell?.dateKey === cell.dateKey;

                    return (
                      <Box
                        key={cell.dateKey}
                        component="button"
                        type="button"
                        role="gridcell"
                        ref={(el: HTMLButtonElement | null) => {
                          if (el) {
                            cellRefs.current.set(cell.dateKey, el);
                          } else {
                            cellRefs.current.delete(cell.dateKey);
                          }
                        }}
                        aria-label={ariaLabel}
                        aria-pressed={isSelected}
                        data-date={cell.dateKey}
                        data-count={cell.count}
                        data-level={cell.level}
                        onClick={() =>
                          setSelectedCell((prev) =>
                            prev?.dateKey === cell.dateKey ? null : cell,
                          )
                        }
                        onMouseEnter={(
                          e: React.MouseEvent<HTMLButtonElement>,
                        ) =>
                          setHoveredState({
                            cell,
                            anchorEl: e.currentTarget,
                          })
                        }
                        onFocus={(e: React.FocusEvent<HTMLButtonElement>) =>
                          setHoveredState({
                            cell,
                            anchorEl: e.currentTarget,
                          })
                        }
                        onBlur={() =>
                          setHoveredState((prev) =>
                            prev?.cell.dateKey === cell.dateKey ? null : prev,
                          )
                        }
                        onKeyDown={(
                          e: React.KeyboardEvent<HTMLButtonElement>,
                        ) => handleCellKeyDown(cell, e)}
                        sx={{
                          p: 0,
                          m: 0,
                          display: "block",
                          cursor: "pointer",
                          appearance: "none",
                          width: "100%",
                          aspectRatio: "1 / 1",
                          borderRadius: `${radii.xs}px`,
                          backgroundColor: swatch.bg,
                          border: isSelected
                            ? `1.5px solid ${theme.palette.primary.main}`
                            : `1px solid ${swatch.border}`,
                          transition:
                            "transform 100ms ease, border-color 100ms ease",
                          "&:hover": {
                            borderColor: theme.palette.primary.main,
                            transform: "scale(1.12)",
                            zIndex: 1,
                          },
                          "&:focus-visible": {
                            outline: `2px solid ${theme.palette.primary.main}`,
                            outlineOffset: "1px",
                            zIndex: 2,
                          },
                        }}
                      />
                    );
                  })}
                </Box>
              );
            })}
          </Box>
        </Box>

        <Popper
          open={Boolean(hoveredState)}
          anchorEl={hoveredState?.anchorEl ?? null}
          placement="top"
          transition
          modifiers={[{name: "offset", options: {offset: [0, 8]}}]}
          sx={{zIndex: theme.zIndex.tooltip, pointerEvents: "none"}}
        >
          {({TransitionProps}) => (
            <Fade {...TransitionProps} timeout={100}>
              <Paper
                elevation={0}
                sx={{
                  px: 1.5,
                  py: 1,
                  borderRadius: `${radii.sm}px`,
                  border: `1px solid ${theme.palette.lineShade?.main ?? theme.palette.divider}`,
                  backgroundColor:
                    theme.palette.mode === "dark"
                      ? brandColors.ink
                      : theme.palette.background.paper,
                  boxShadow:
                    theme.palette.mode === "dark"
                      ? "0 6px 18px rgba(0, 0, 0, 0.55)"
                      : "0 6px 18px rgba(17, 24, 39, 0.12)",
                }}
              >
                {hoveredState && (
                  <Stack spacing={0.25}>
                    <Typography
                      variant="caption"
                      sx={{
                        ...tabularNums,
                        fontWeight: 600,
                        color: "text.primary",
                        lineHeight: 1.3,
                      }}
                    >
                      {formatActivityText(
                        hoveredState.cell.count,
                        t,
                        formatInteger,
                      )}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        color: "text.secondary",
                        fontSize: "0.72rem",
                        lineHeight: 1.3,
                      }}
                    >
                      {formatHeatmapDate(
                        hoveredState.cell.dateKey,
                        locale,
                        "full",
                      )}
                    </Typography>
                  </Stack>
                )}
              </Paper>
            </Fade>
          )}
        </Popper>

        <Stack
          direction={{xs: "column", sm: "row"}}
          spacing={1.5}
          sx={{
            alignItems: {xs: "flex-start", sm: "center"},
            justifyContent: "space-between",
            mt: 2,
            pt: 1.75,
            borderTop: `1px solid ${theme.palette.divider}`,
          }}
        >
          <Typography
            variant="caption"
            aria-live="polite"
            sx={{
              ...tabularNums,
              color: activeInspectionCell ? "text.primary" : "text.secondary",
              fontSize: "0.75rem",
            }}
          >
            {activeInspectionCell
              ? t("accountAnalytics.heatmap.selectedDay", {
                  date: formatHeatmapDate(
                    activeInspectionCell.dateKey,
                    locale,
                    "full",
                  ),
                  activity: formatActivityText(
                    activeInspectionCell.count,
                    t,
                    formatInteger,
                  ),
                })
              : t("accountAnalytics.heatmap.inspectHint")}
          </Typography>

          <Stack
            direction="row"
            spacing={0.75}
            sx={{alignItems: "center", flexShrink: 0}}
          >
            <Typography
              variant="caption"
              sx={{
                ...monoKicker,
                fontSize: "0.65rem",
                color: "text.secondary",
              }}
            >
              {t("accountAnalytics.heatmap.legend.less")}
            </Typography>
            <Stack direction="row" spacing={0.5} sx={{alignItems: "center"}}>
              {levelBounds.map((bound) => {
                const swatch = palette[bound.level];
                const title = formatLevelBoundTitle(bound, t, formatInteger);
                return (
                  <Box
                    key={bound.level}
                    title={title}
                    aria-label={title}
                    sx={{
                      width: 12,
                      height: 12,
                      borderRadius: `${radii.xs}px`,
                      backgroundColor: swatch.bg,
                      border: `1px solid ${swatch.border}`,
                    }}
                  />
                );
              })}
            </Stack>
            <Typography
              variant="caption"
              sx={{
                ...monoKicker,
                fontSize: "0.65rem",
                color: "text.secondary",
              }}
            >
              {t("accountAnalytics.heatmap.legend.more")}
            </Typography>
          </Stack>
        </Stack>
      </Surface>
    </Stack>
  );
}
