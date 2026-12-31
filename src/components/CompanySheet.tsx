import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "./Icon";
import type { CompanyAbout } from "../lib/api";
import { colors, fonts, hairline, radius, space, type as t } from "../theme";

/* The summary above a company's sheet.
 *
 * Every figure here is the server's, printed as sent. The labels change from
 * one company to the next, so there is nothing to hard-code and nothing to
 * work out: a seat count this screen calculated could disagree with the sheet
 * directly below it, and then neither number would be worth reading.
 *
 * Three blocks become three groups, in order. Block 1 is description — a
 * sentence against a word — and is laid out as stacked pairs; blocks 2 and 3
 * are figures, so they sit label-left value-right where the eye can run down
 * the column of numbers.
 *
 * The notes are folded away. They explain how to read the sheet, which is
 * worth having and is not worth a screenful before the sheet itself.
 */
export function CompanySheet({ about }: { about: CompanyAbout | null | undefined }) {
  const [notesOpen, setNotesOpen] = useState(false);
  if (!about || (!about.facts.length && !about.notes.length)) return null;

  const blocks = [...new Set(about.facts.map((f) => f.block))].sort((a, b) => a - b);

  return (
    <View style={s.card}>
      {blocks.map((b, i) => {
        const rows = about.facts.filter((f) => f.block === b);
        const figures = b !== 1;
        return (
          <View key={b} style={i === 0 ? null : s.next}>
            {rows.map((f) => (
              <View key={`${f.block}-${f.label}`} style={figures ? s.figure : s.pair}>
                <Text style={[t.label, figures ? { flex: 1 } : null]}>{f.label}</Text>
                <Text
                  style={[
                    figures ? s.number : [t.body, { marginTop: 2 }],
                    figures ? null : { color: colors.ink },
                  ]}
                >
                  {pretty(f.value)}
                </Text>
              </View>
            ))}
          </View>
        );
      })}

      {about.notes.length ? (
        <Pressable
          onPress={() => setNotesOpen((v) => !v)}
          style={({ pressed }) => [s.notesBar, pressed ? { opacity: 0.7 } : null]}
          accessibilityRole="button"
          accessibilityLabel="Notes: how to read this sheet"
        >
          <Text style={[t.small, { color: colors.accent, flex: 1 }]}>Notes: how to read this sheet</Text>
          <Icon name="chevron" size={16} color={colors.accent} />
        </Pressable>
      ) : null}

      {notesOpen
        ? about.notes.map((n, i) => (
            <Text key={i} style={[t.small, { paddingHorizontal: space.md, paddingBottom: space.sm }]}>
              {n}
            </Text>
          ))
        : null}
    </View>
  );
}

/** A plain number gets separators; anything else is printed as it came. */
function pretty(v: string): string {
  return /^\d+(\.\d+)?$/.test(v) ? Number(v).toLocaleString("en-IN") : v;
}

const s = StyleSheet.create({
  card: {
    marginHorizontal: space.lg,
    marginTop: space.md,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  next: { borderTopWidth: hairline, borderTopColor: colors.line },
  pair: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  figure: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  number: { fontFamily: fonts.mono, fontSize: 15, color: colors.ink },
  notesBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
  },
});
