import { StyleSheet, Text, View } from "react-native";
import type { CompanyMembers, OrgMember } from "../lib/api";
import { colors, hairline, radius, space, type as t } from "../theme";

/* One row of the org sheet, read down instead of across.
 *
 * The website prints this sheet as a table seven columns wide — department,
 * sub-department, designation, appointed person, status, reports to, level —
 * and a phone has room for about two. Nothing is dropped to make it fit. The
 * list row is the index, carrying the three things you scan by; this is the
 * record, and every column of the website's table is here, labelled, one to
 * a line.
 *
 * A field with nothing in it still prints, as an em dash. On an org sheet the
 * blanks are half the information — a seat nobody reports to, a department
 * with no sub-department under it, a position with no one appointed — and a
 * field that disappears when it is empty makes two different seats look like
 * the same seat.
 */
export function OrgMemberRecord({ view, member }: { view: CompanyMembers; member: OrgMember }) {
  const by = new Map(view.departments.map((x) => [x.id, x.name]));
  const dept = (id: string | null) => (id ? (by.get(id) ?? "—") : "—");

  const rows: [string, string][] = [
    ["Department", dept(member.departmentId)],
    ["Sub-department", dept(member.subDepartmentId)],
    ["Designation", member.title],
    ["Appointed person", member.isAssigned && member.name ? member.name : "—"],
    ["Status", member.isAi ? "Agent" : (member.status ?? "—")],
    ["Reports to", member.reportsTo ?? "—"],
    ["Level", member.level ?? "—"],
    ["Engagement", member.engagement ?? "—"],
  ];
  /* Only a seat somebody holds has a login, and it is the one field here the
     website's table has no column for. It earns its line: it is what you need
     to tell two people of the same name apart. */
  if (member.account) rows.push(["Login", member.account.loginId]);

  return (
    <View style={s.card}>
      {rows.map(([label, value], i) => (
        <View key={label} style={[s.line, i === 0 ? null : s.rule]}>
          <Text style={[t.label, s.key]}>{label}</Text>
          <Text style={[t.body, s.value]}>{value}</Text>
        </View>
      ))}

      {/* The website hangs this off a small "i" beside the designation. It is
          the only free text on the sheet and often the only thing that says
          why the seat exists at all, so here it is written out rather than
          folded behind anything. */}
      {member.note ? (
        <View style={[s.note, s.rule]}>
          <Text style={t.label}>NOTE</Text>
          <Text style={[t.small, { marginTop: 4 }]}>{member.note}</Text>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  line: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  rule: { borderTopWidth: hairline, borderTopColor: colors.line },
  /* Wide enough for "APPOINTED PERSON" on one line at 11px with the label's
     letter-spacing; anything longer wraps, which is why the row aligns to the
     top rather than the middle. */
  key: { width: 124, paddingTop: 3 },
  value: { flex: 1 },
  note: { paddingHorizontal: space.md, paddingVertical: space.md },
});
