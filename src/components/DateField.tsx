import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button } from "./ui";
import { Sheet } from "./Sheet";
import { Icon } from "./Icon";
import { colors, fonts, hairline, radius, space, type as t } from "../theme";

/* A date, chosen rather than typed.
 *
 * Written in JavaScript on purpose. A native picker would mean another
 * native module, and a native module means a new build of the app before
 * anybody can use it — for a calendar, that is a poor trade. This renders
 * anywhere the app already runs.
 *
 * Three views, not one. A month grid alone is fine for "next Thursday" and
 * useless for a date of birth: reaching 1991 from here is four hundred taps
 * on an arrow. So the month's name opens a year of months, and the year
 * opens a page of twelve years, and each page steps by its own unit. Three
 * taps and a page or two reaches any date in a century.
 *
 * The value it keeps and hands back is YYYY-MM-DD, which is what the forms
 * send, and it is built from the parts of a local date rather than from
 * toISOString(): that converts to UTC first, so east of Greenwich an evening
 * tap lands on tomorrow and west of it on yesterday.
 */

const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** How many years a year page shows. Twelve lays out three by four, the same
 *  shape as the months, so the two pages do not jump about. */
const PAGE = 12;

const pad = (n: number) => String(n).padStart(2, "0");
export const asKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Midnight today, for comparing days without the time of day getting in. */
const today = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

const parse = (key: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
};

/** "31 January 2027" — the long form, because a date read back as digits is
 *  the kind of thing people misread by a month. */
export function dateWords(key: string): string {
  const d = parse(key);
  return d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : "";
}

/** Monday-first, so the two weekend days sit together at the end. */
function monthGrid(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= days; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** The first year of the page a year falls on, counted from year 0 so the
 *  pages are the same wherever you enter them. */
const pageStart = (year: number) => year - ((year % PAGE) + PAGE) % PAGE;

export function DateField({
  label,
  value,
  onChange,
  hint,
  /** Nothing before this day can be chosen. Pass null to allow any — which
   *  is what a date of birth needs, and what a date already in the past
   *  needs to stay editable. */
  notBefore = today(),
}: {
  label: string;
  value: string;
  onChange: (key: string) => void;
  hint?: string;
  notBefore?: Date | null;
}) {
  const [open, setOpen] = useState(false);
  const chosen = parse(value);
  const [shown, setShown] = useState(() => chosen ?? today());
  /* Which of the three is on screen. Always opens on days: that is what most
     of these fields are for, and a picker that starts a level up makes the
     common case slower to pay for the rare one. */
  const [view, setView] = useState<"day" | "month" | "year">("day");

  function pick(d: Date) {
    onChange(asKey(d));
    setOpen(false);
  }

  const cells = monthGrid(shown.getFullYear(), shown.getMonth());
  const floor = notBefore ? notBefore.getTime() : null;
  const minYear = notBefore ? notBefore.getFullYear() : null;
  const minMonth = notBefore ? notBefore.getMonth() : 0;

  const first = pageStart(shown.getFullYear());
  const years = Array.from({ length: PAGE }, (_, i) => first + i);

  const step = (by: number) =>
    setShown((m) =>
      view === "day"
        ? new Date(m.getFullYear(), m.getMonth() + by, 1)
        : view === "month"
          ? new Date(m.getFullYear() + by, m.getMonth(), 1)
          : new Date(m.getFullYear() + by * PAGE, m.getMonth(), 1),
    );

  /* Stepping back out of the allowed range is not offered, rather than
     offered and then refused. */
  const backOff =
    minYear === null
      ? false
      : view === "day"
        ? shown.getFullYear() === minYear && shown.getMonth() <= minMonth
        : view === "month"
          ? shown.getFullYear() <= minYear
          : first <= minYear;

  const heading =
    view === "day"
      ? `${MONTHS[shown.getMonth()]} ${shown.getFullYear()}`
      : view === "month"
        ? String(shown.getFullYear())
        : `${first} – ${first + PAGE - 1}`;

  return (
    <View style={{ marginBottom: space.lg }}>
      <Text style={[t.label, { marginBottom: 6 }]}>{label}</Text>
      <Pressable
        onPress={() => {
          setShown(parse(value) ?? today());
          setView("day");
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={value ? `${label}: ${dateWords(value)}` : `${label}: not set`}
        style={({ pressed }) => [s.box, pressed ? { opacity: 0.6 } : null]}
      >
        <Text style={[t.body, !value ? { color: colors.dim } : null]} numberOfLines={1}>
          {value ? dateWords(value) : "Choose a date"}
        </Text>
        <Icon name="clock" size={18} color={colors.dim} />
      </Pressable>
      {hint ? <Text style={[t.small, { marginTop: 4 }]}>{hint}</Text> : null}

      <Sheet visible={open} onClose={() => setOpen(false)} title={label} subtitle={value ? dateWords(value) : "Nothing chosen"}>
        <View style={s.head}>
          <Button
            variant="quiet"
            icon="chevronBack"
            iconOnly
            disabled={backOff}
            label={view === "day" ? "Previous month" : view === "month" ? "Previous year" : "Earlier years"}
            onPress={() => step(-1)}
          />
          {/* The heading is the way up a level: tap the month to get the year,
              tap the year to get the decade. The year page has nowhere above
              it, so there it is a plain heading and says so to a reader. */}
          <Pressable
            disabled={view === "year"}
            onPress={() => setView(view === "day" ? "month" : "year")}
            accessibilityRole={view === "year" ? "header" : "button"}
            accessibilityLabel={
              view === "day" ? `${heading}. Choose a month` : view === "month" ? `${heading}. Choose a year` : heading
            }
            style={({ pressed }) => [s.heading, pressed && view !== "year" ? { opacity: 0.6 } : null]}
          >
            <Text style={[t.h3, view !== "year" ? { color: colors.accent } : null]}>{heading}</Text>
          </Pressable>
          <Button
            variant="quiet"
            icon="chevron"
            iconOnly
            label={view === "day" ? "Next month" : view === "month" ? "Next year" : "Later years"}
            onPress={() => step(1)}
          />
        </View>

        {view === "day" ? (
          <>
            <View style={s.week}>
              {DAYS.map((d, i) => (
                <Text key={`${d}${i}`} style={[t.label, s.cell, { textAlign: "center" }]}>
                  {d}
                </Text>
              ))}
            </View>

            <View style={s.grid}>
              {cells.map((d, i) => {
                if (!d) return <View key={`gap${i}`} style={s.cell} />;
                const key = asKey(d);
                const on = key === value;
                const past = floor !== null && d.getTime() < floor;
                return (
                  <Pressable
                    key={key}
                    disabled={past}
                    onPress={() => pick(d)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on, disabled: past }}
                    accessibilityLabel={dateWords(key)}
                    style={({ pressed }) => [s.cell, s.day, on ? s.dayOn : null, pressed && !past ? { opacity: 0.6 } : null]}
                  >
                    <Text style={[s.dayText, on ? s.dayTextOn : null, past ? { color: colors.dim } : null]}>{d.getDate()}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : view === "month" ? (
          <View style={s.grid}>
            {SHORT.map((name, i) => {
              const year = shown.getFullYear();
              /* The whole month is out only when its last day is: a month the
                 floor falls inside is still partly choosable. */
              const out = minYear !== null && (year < minYear || (year === minYear && i < minMonth));
              const on = chosen !== null && chosen.getFullYear() === year && chosen.getMonth() === i;
              return (
                <Pressable
                  key={name}
                  disabled={out}
                  onPress={() => {
                    setShown(new Date(year, i, 1));
                    setView("day");
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: out }}
                  accessibilityLabel={`${MONTHS[i]} ${year}`}
                  style={({ pressed }) => [s.third, s.chip, on ? s.dayOn : null, pressed && !out ? { opacity: 0.6 } : null]}
                >
                  <Text style={[s.dayText, on ? s.dayTextOn : null, out ? { color: colors.dim } : null]}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View style={s.grid}>
            {years.map((y) => {
              const out = minYear !== null && y < minYear;
              const on = chosen !== null && chosen.getFullYear() === y;
              return (
                <Pressable
                  key={y}
                  disabled={out}
                  onPress={() => {
                    setShown(new Date(y, shown.getMonth(), 1));
                    setView("month");
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: out }}
                  accessibilityLabel={String(y)}
                  style={({ pressed }) => [s.third, s.chip, on ? s.dayOn : null, pressed && !out ? { opacity: 0.6 } : null]}
                >
                  <Text style={[s.dayText, on ? s.dayTextOn : null, out ? { color: colors.dim } : null]}>{y}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={{ gap: space.sm, marginTop: space.md }}>
          <Button variant="secondary" label="Today" onPress={() => pick(today())} />
          {value ? <Button variant="quiet" label="Clear it" onPress={() => (onChange(""), setOpen(false))} /> : null}
        </View>
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: 46,
    paddingHorizontal: space.md,
    backgroundColor: colors.surface,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
  },
  head: { flexDirection: "row", alignItems: "center", marginBottom: space.sm },
  heading: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 46 },
  week: { flexDirection: "row", marginBottom: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  /* A seventh each, so the grid lines up whatever the screen is. */
  cell: { width: `${100 / 7}%`, height: 42, justifyContent: "center" },
  /* A third each: twelve months and twelve years both lay out three by four. */
  third: { width: `${100 / 3}%`, height: 52, justifyContent: "center" },
  chip: { alignItems: "center", justifyContent: "center", borderRadius: radius.button },
  day: { alignItems: "center", justifyContent: "center", borderRadius: radius.button },
  dayOn: { backgroundColor: colors.accent },
  dayText: { fontFamily: fonts.body, fontSize: 15, color: colors.ink },
  dayTextOn: { fontFamily: fonts.bodySemi, color: colors.accentInk },
});
