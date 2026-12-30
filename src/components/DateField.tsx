import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button } from "./ui";
import { Sheet } from "./Sheet";
import { Icon } from "./Icon";
import { colors, fonts, hairline, radius, space, type as t } from "../theme";

/* A date, chosen from a month rather than typed.
 *
 * Written in JavaScript on purpose. A native picker would mean another
 * native module, and a native module means a new build of the app before
 * anybody can use it — for a calendar, that is a poor trade. This renders
 * anywhere the app already runs.
 *
 * The value it keeps and hands back is YYYY-MM-DD, which is what the ticket
 * form sends, and it is built from the parts of a local date rather than
 * from toISOString(): that converts to UTC first, so east of Greenwich an
 * evening tap lands on tomorrow and west of it on yesterday.
 */

const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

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

export function DateField({
  label,
  value,
  onChange,
  hint,
  /** Nothing before this day can be chosen. Pass null to allow any. */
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

  function pick(d: Date) {
    onChange(asKey(d));
    setOpen(false);
  }

  const cells = monthGrid(shown.getFullYear(), shown.getMonth());
  const floor = notBefore ? notBefore.getTime() : null;

  return (
    <View style={{ marginBottom: space.lg }}>
      <Text style={[t.label, { marginBottom: 6 }]}>{label}</Text>
      <Pressable
        onPress={() => {
          setShown(parse(value) ?? today());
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
            label="Previous month"
            onPress={() => setShown((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
          />
          <Text style={[t.h3, { flex: 1, textAlign: "center" }]}>
            {MONTHS[shown.getMonth()]} {shown.getFullYear()}
          </Text>
          <Button
            variant="quiet"
            icon="chevron"
            iconOnly
            label="Next month"
            onPress={() => setShown((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
          />
        </View>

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
  week: { flexDirection: "row", marginBottom: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  /* A seventh each, so the grid lines up whatever the screen is. */
  cell: { width: `${100 / 7}%`, height: 42, justifyContent: "center" },
  day: { alignItems: "center", justifyContent: "center", borderRadius: radius.button },
  dayOn: { backgroundColor: colors.accent },
  dayText: { fontFamily: fonts.body, fontSize: 15, color: colors.ink },
  dayTextOn: { fontFamily: fonts.bodySemi, color: colors.accentInk },
});
