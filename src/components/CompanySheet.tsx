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
 * Every row is one line: the label on the left, the value against it on the
 * right, all three blocks alike. Block 1 used to stack its value under its
 * label, which made the first five rows twice the height of the twelve below
 * them and broke the column the eye runs down.
 *
 * The two kinds of row differ only in how they settle. Block 1 is
 * description, and a sentence long enough to wrap should start level with
 * its label, so it hangs from the top. Blocks 2 and 3 are single figures
 * against labels that sometimes wrap, and a number reads best centred on the
 * words it answers.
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
              <View key={`${f.block}-${f.label}`} style={[s.line, figures ? s.mid : s.top]}>
                <Text style={[t.label, figures ? { flex: 1 } : s.key]}>{f.label}</Text>
                <Text style={figures ? s.number : [t.body, s.value]}>{pretty(f.value)}</Text>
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
  line: {
    flexDirection: "row",
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  mid: { alignItems: "center" },
  top: { alignItems: "flex-start" },
  /* Wide enough for the words a sheet's first block uses — INDUSTRY, COMPANY,
     MINISTER, DEPARTMENTS — at 11px with the label's letter-spacing. A longer
     one wraps, which is why this row hangs from the top. The 3 drops the
     label's 14px line onto the value's 22px one. */
  key: { width: 104, paddingTop: 3 },
  value: { flex: 1, color: colors.ink },
  number: { fontFamily: fonts.mono, fontSize: 15, color: colors.ink },
  notesBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
  },
});
