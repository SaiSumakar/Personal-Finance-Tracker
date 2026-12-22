import { useState } from "react";

import { inRange, periodRange, today, type DayRange, type Period } from "@/domain/dates";
import { useSettingsStore } from "@/features/settings/stores/settings.store";

import type { ActivityLink } from "./open-activity";
import { toggleId, type ActiveFilter } from "./components/PeriodControls";

type Names = { accountById: Map<string, { name: string }>; categoryById: Map<string, { name: string }> };

/**
 * The period and the account and category filters Activity and Insights share, with the props
 * their PeriodNav and FilterSheet take and the removable chips for the filters that are on.
 */
export function usePeriodFilters(initial: Partial<ActivityLink> = {}) {
  const startDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const [period, setPeriod] = useState<Period>(initial.period ?? "month");
  const [range, setRange] = useState<DayRange>(() => periodRange(period, initial.day ?? today(), startDay));
  // Another month start: a month kept from before it would overlap its neighbours.
  const [rangeStartDay, setRangeStartDay] = useState(startDay);
  if (startDay !== rangeStartDay) {
    setRangeStartDay(startDay);
    setRange(periodRange(period, inRange(today(), range) ? today() : range.start, startDay));
  }
  // A new day: a period that was the current one moves to the new current one; a past one stays.
  const [seenToday, setSeenToday] = useState(today);
  if (today() !== seenToday) {
    setSeenToday(today());
    if (inRange(seenToday, range)) setRange(periodRange(period, today(), startDay));
  }
  const [accountIds, setAccountIds] = useState<string[]>(initial.accountIds ?? []);
  const [categoryIds, setCategoryIds] = useState<string[]>(initial.categoryId ? [initial.categoryId] : []);
  const [showFilters, setShowFilters] = useState(false);

  return {
    period,
    range,
    accountIds,
    categoryIds,
    navProps: {
      period,
      range,
      startDay,
      onChange: (p: Period, r: DayRange) => {
        setPeriod(p);
        setRange(r);
      },
    },
    sheetProps: {
      open: showFilters,
      onClose: () => setShowFilters(false),
      accountIds,
      categoryIds,
      onAccountIds: setAccountIds,
      onCategoryIds: setCategoryIds,
    },
    openFilters: () => setShowFilters(true),
    clear: () => {
      setAccountIds([]);
      setCategoryIds([]);
    },
    /** One removable chip per account and category filter that is on. */
    chips: (names: Names | undefined): ActiveFilter[] => [
      ...accountIds.map((id) => ({
        key: `a:${id}`,
        label: names?.accountById.get(id)?.name ?? "Account",
        onRemove: () => setAccountIds(toggleId(accountIds, id)),
      })),
      ...categoryIds.map((id) => ({
        key: `c:${id}`,
        label: names?.categoryById.get(id)?.name ?? "Category",
        onRemove: () => setCategoryIds(toggleId(categoryIds, id)),
      })),
    ],
  };
}
