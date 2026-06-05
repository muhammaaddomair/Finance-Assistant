export type DateRange = {
  start: string;
  end: string;
  label: string;
};

function toIsoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function startOfMonth(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function endOfMonth(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

export function currentMonthRange(): DateRange {
  const now = new Date();
  return {
    start: toIsoDate(startOfMonth(now)),
    end: toIsoDate(endOfMonth(now)),
    label: "this month",
  };
}

export function previousMonthRange(): DateRange {
  const now = new Date();
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return {
    start: toIsoDate(startOfMonth(previous)),
    end: toIsoDate(endOfMonth(previous)),
    label: "last month",
  };
}

export function resolveDateRange(message: string): DateRange {
  const lower = message.toLowerCase();

  if (lower.includes("last month") || lower.includes("previous month")) {
    return previousMonthRange();
  }

  const monthNames = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
  ];
  const matchedMonth = monthNames.findIndex((month) => lower.includes(month));

  if (matchedMonth >= 0) {
    const now = new Date();
    const rangeDate = new Date(now.getFullYear(), matchedMonth, 1);
    return {
      start: toIsoDate(startOfMonth(rangeDate)),
      end: toIsoDate(endOfMonth(rangeDate)),
      label: monthNames[matchedMonth],
    };
  }

  return currentMonthRange();
}
