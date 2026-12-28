import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, hairline, space, type as t } from "../theme";

/* Charts — two forms, one hue.
 *
 * Everything on this screen is a count of the same thing measured along a
 * different axis: requests by model, requests by person, requests by day.
 * That is one series, so it gets one colour (the accent) and no legend —
 * a legend for a single series tells the reader nothing they cannot see.
 *
 * Both forms carry their numbers as text beside the mark. On a phone there
 * is no hover to fall back on, and a bar you cannot read the value off is a
 * decoration; printing it also means the chart is its own table, which is
 * what a screen reader walks. The mark carries the proportion, the text
 * carries the figure, and neither is load-bearing on its own.
 *
 * Text never wears the series colour — labels and values stay in ink and
 * dim, so the one coloured thing on the row is the bar. */

const TRACK = 8; // bar thickness; thin enough to read as a mark, not a block

/** One row of a horizontal bar list: a name, its figure, and the proportion. */
export function Bars({
  rows,
  empty,
}: {
  /* `note` sits on the label's line and has room for one fact. `detail`
     is the line under the track, for a row that carries a small table —
     the leader dashboard's per-industry figures, which the web shows as
     eight columns and a phone cannot. */
  rows: { key: string; label: string; value: number; note?: string; detail?: string }[];
  empty?: string;
}) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  /* All-zero is the same nothing as no rows at all, and it is the commoner
     one: the server sends every intent and every industry whether or not
     anything landed in them. Drawn literally that is a column of 2px stubs
     that looks like a rendering fault. */
  if (rows.length === 0 || rows.every((r) => r.value === 0)) {
    return (
      <View style={s.pad}>
        <Text style={t.small}>{empty ?? "Nothing to show yet."}</Text>
      </View>
    );
  }
  return (
    <View style={s.pad}>
      {rows.map((r) => (
        <View key={r.key} style={s.bar}>
          <View style={s.barHead}>
            <Text style={[t.small, s.barLabel]} numberOfLines={1}>
              {r.label}
            </Text>
            <Text style={t.small}>{r.note ? `${r.value} · ${r.note}` : String(r.value)}</Text>
          </View>
          {/* The track is the full width, so a short bar still reads as
              "a little of the same whole" rather than as a missing row. */}
          <View style={s.track}>
            {/* A true zero gets no mark at all. The 2% floor is there so a
                small-but-real value stays visible; giving the same stub to a
                zero makes an empty category look like a rendering fault. */}
            <View style={[s.fill, { width: r.value === 0 ? 0 : `${Math.max(2, (r.value / top) * 100)}%` }]} />
          </View>
          {r.detail ? (
            <Text style={[t.small, { marginTop: 4 }]} numberOfLines={2}>
              {r.detail}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** A column per day. Tap one to read the day and its count. */
export function Columns({
  rows,
  height = 96,
  empty,
}: {
  rows: { day: string; value: number }[];
  height?: number;
  empty?: string;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const top = Math.max(1, ...rows.map((r) => r.value));
  const total = rows.reduce((a, r) => a + r.value, 0);

  const firstDay = rows[0];
  const lastDay = rows[rows.length - 1];

  if (rows.length === 0 || total === 0 || !firstDay || !lastDay) {
    return (
      <View style={s.pad}>
        <Text style={t.small}>{empty ?? "No days with any traffic yet."}</Text>
      </View>
    );
  }

  const on = picked ? rows.find((r) => r.day === picked) : undefined;
  const busiest = rows.reduce((a, r) => (r.value > a.value ? r : a), firstDay);

  return (
    <View style={s.pad}>
      {/* The read-out sits above the plot so a tap does not reflow the
          columns under your finger. Without a tap it names the busiest day,
          which is the one figure people look for first. */}
      <Text style={[t.small, s.readout]}>
        {on
          ? `${fmtDay(on.day)} · ${on.value} ${on.value === 1 ? "request" : "requests"}`
          : `Busiest ${fmtDay(busiest.day)} · ${busiest.value} · tap a day`}
      </Text>

      <View style={[s.plot, { height }]}>
        {rows.map((r) => {
          const lit = r.day === picked;
          return (
            <Pressable
              key={r.day}
              onPress={() => setPicked(lit ? null : r.day)}
              /* The hit target is the whole column slot, floor to ceiling —
                 a 3px-tall bar for a quiet day is not something you can hit. */
              style={s.slot}
              accessibilityRole="button"
              accessibilityLabel={`${fmtDay(r.day)}, ${r.value} ${r.value === 1 ? "request" : "requests"}`}
            >
              <View
                style={[
                  s.col,
                  { height: Math.max(2, (r.value / top) * (height - 2)) },
                  lit ? s.colOn : null,
                ]}
              />
            </Pressable>
          );
        })}
      </View>

      {/* Only the ends are labelled. A tick under all thirty columns is a
          grey smear nobody reads, and the tap read-out covers the middle. */}
      <View style={s.axis}>
        <Text style={t.label}>{fmtDay(firstDay.day)}</Text>
        <Text style={t.label}>{fmtDay(lastDay.day)}</Text>
      </View>
    </View>
  );
}

/** "2026-12-24" → "24 Dec". The server sends plain days, not instants. */
export function fmtDay(day: string) {
  const d = new Date(`${day}T00:00:00`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Sum the rows the monitoring feed sends per day per industry into one series. */
export function perDay(rows: { day: string; count: number }[]) {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.day, (by.get(r.day) ?? 0) + r.count);
  return [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, value]) => ({ day, value }));
}

const s = StyleSheet.create({
  pad: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm },
  bar: { gap: 4 },
  barHead: { flexDirection: "row", justifyContent: "space-between", gap: space.sm },
  barLabel: { flexShrink: 1, color: colors.ink },
  track: { height: TRACK, borderRadius: 4, backgroundColor: colors.wash, overflow: "hidden" },
  fill: { height: TRACK, borderRadius: 4, backgroundColor: colors.accent },
  readout: { color: colors.dim },
  plot: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  slot: { flex: 1, height: "100%", justifyContent: "flex-end" },
  /* Every column is the series colour; the tapped one goes to ink. That is a
     state, not a second series, and ink is the one other colour on the page
     dark enough to read at 3px wide. */
  col: { borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: colors.accent },
  colOn: { backgroundColor: colors.ink },
  axis: { flexDirection: "row", justifyContent: "space-between" },
});
