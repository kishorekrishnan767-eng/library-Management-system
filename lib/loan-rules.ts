export type FineSlab = { from_day: number; to_day: number | null; rate_per_day: number; role?: string | null; active?: boolean };
export type FineSnapshot = {
  dueDate: string;
  graceDays: number;
  finesEnabled: boolean;
  countHolidays: boolean;
  slabs: FineSlab[];
  fineCapType: "flat" | "book_price" | "none";
  fineCapValue: number;
  bookPrice: number | null;
};

function parseDate(date: string) {
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function addCalendarDays(date: string, days: number) {
  const result = parseDate(date);
  result.setUTCDate(result.getUTCDate() + days);
  return isoDate(result);
}

export function isWorkingDay(date: string, holidayDates: ReadonlySet<string>, sundayClosed: boolean) {
  const dayOfWeek = parseDate(date).getUTCDay();
  return !holidayDates.has(date) && !(sundayClosed && dayOfWeek === 0);
}

export function calculateDueDate(date: string, loanDays: number, options: { extendToWorkingDay: boolean; holidayDates?: ReadonlySet<string>; sundayClosed?: boolean }) {
  let dueDate = addCalendarDays(date, loanDays);
  if (options.extendToWorkingDay) {
    const holidays = options.holidayDates ?? new Set<string>();
    while (!isWorkingDay(dueDate, holidays, options.sundayClosed ?? true)) dueDate = addCalendarDays(dueDate, 1);
  }
  return dueDate;
}

export function calculateFineFromSnapshot(snapshot: FineSnapshot, asOf: string, holidays: ReadonlySet<string> = new Set(), sundayClosed = true) {
  if (!snapshot.finesEnabled) return 0;
  const lastNoFineDate = addCalendarDays(snapshot.dueDate, snapshot.graceDays);
  if (asOf <= lastNoFineDate) return 0;
  let chargeDay = addCalendarDays(lastNoFineDate, 1);
  let overdueIndex = 0;
  let total = 0;
  const slabs = [...snapshot.slabs].filter((slab) => slab.active !== false).sort((a, b) => a.from_day - b.from_day);
  const fallbackRate = slabs.at(-1)?.rate_per_day ?? 0;
  while (chargeDay <= asOf) {
    if (snapshot.countHolidays || isWorkingDay(chargeDay, holidays, sundayClosed)) {
      overdueIndex += 1;
      const slab = slabs.find((item) => item.from_day <= overdueIndex && (item.to_day == null || overdueIndex <= item.to_day));
      total += slab?.rate_per_day ?? fallbackRate;
    }
    chargeDay = addCalendarDays(chargeDay, 1);
  }
  if (snapshot.fineCapType === "flat") total = Math.min(total, snapshot.fineCapValue);
  if (snapshot.fineCapType === "book_price" && snapshot.bookPrice != null) total = Math.min(total, snapshot.bookPrice);
  return Math.round(Math.max(total, 0) * 100) / 100;
}

export function renderTemplate(template: string, values: Record<string, string | number | null | undefined>) {
  const unknown = new Set<string>();
  const rendered = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key: string) => {
    if (!(key in values) || values[key] == null) {
      unknown.add(key);
      return match;
    }
    return String(values[key]);
  });
  return { rendered, unknown: [...unknown] };
}

export function isValidRegisterNumber(value: string, pattern: string) {
  try {
    return new RegExp(pattern).test(value.trim());
  } catch {
    return false;
  }
}

export function hasOverlappingFineSlabs(slabs: FineSlab[]) {
  const active = slabs.filter((slab) => slab.active !== false);
  for (let leftIndex = 0; leftIndex < active.length; leftIndex += 1) {
    const left = active[leftIndex];
    if (!left) continue;
    for (let rightIndex = leftIndex + 1; rightIndex < active.length; rightIndex += 1) {
      const right = active[rightIndex];
      if (!right || (left.role ?? null) !== (right.role ?? null)) continue;
      if ((left.to_day ?? Number.POSITIVE_INFINITY) >= right.from_day && (right.to_day ?? Number.POSITIVE_INFINITY) >= left.from_day) return true;
    }
  }
  return false;
}
