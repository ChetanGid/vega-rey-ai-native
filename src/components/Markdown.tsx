import { Fragment, useState, type ReactNode } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { colors, fonts, hairline, radius, space, type as t } from "../theme";

/* Workflow 18, step 1 — the answer, read as it was written.
 *
 * Replies come back as markdown. Until now the phone drew them as one block of
 * plain text, so a table arrived as pipes and a code block as backticks. This
 * is the web's renderer (src/components/Markdown.tsx) brought across: the same
 * grammar, the same blocks, the same refusal to touch anything it does not
 * recognise — unknown syntax stays as the characters the model wrote.
 *
 * It builds elements, never HTML, so an answer cannot inject markup. On the
 * phone that matters less than on the web, but the rule is cheap to keep.
 *
 * What is deliberately not here: images, nested lists and task lists. The
 * server's answers do not use them, and a half-drawn nested list reads worse
 * than an indented line. */
export function Markdown({ text, color }: { text: string; color?: string }) {
  return <View style={{ gap: space.sm }}>{blocks(text, color)}</View>;
}

type Block =
  | { kind: "code"; lang: string; body: string }
  | { kind: "heading"; level: number; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "quote"; text: string }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "rule" }
  | { kind: "para"; text: string };

function parse(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  let i = 0;
  const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
  const cells = (l: string) =>
    l
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((c) => c.trim());

  while (i < lines.length) {
    const line = lines[i]!;

    const fence = line.match(/^\s*(```|~~~)\s*([\w+#.-]*)\s*$/);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith(fence[1]!)) body.push(lines[i++]!);
      i++;
      out.push({ kind: "code", lang: fence[2] ?? "", body: body.join("\n") });
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      out.push({ kind: "heading", level: h[1]!.length, text: h[2]! });
      i++;
      continue;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push({ kind: "rule" });
      i++;
      continue;
    }

    // A table needs its separator row (|---|---|) to be a table; one pipe in a
    // sentence is a sentence.
    if (isTableRow(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1]!)) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i]!)) rows.push(cells(lines[i++]!));
      out.push({ kind: "table", head, rows });
      continue;
    }

    const li = line.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
    if (li) {
      const ordered = /\d/.test(li[1]!);
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i]!.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
        if (m && /\d/.test(m[1]!) === ordered) items.push(m[2]!);
        // An indented continuation line belongs to the item above it.
        else if (lines[i]!.trim() && /^\s{2,}/.test(lines[i]!) && items.length)
          items[items.length - 1] += ` ${lines[i]!.trim()}`;
        else break;
        i++;
      }
      out.push({ kind: "list", ordered, items });
      continue;
    }

    if (/^\s*>/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i]!)) q.push(lines[i++]!.replace(/^\s*>\s?/, ""));
      out.push({ kind: "quote", text: q.join(" ") });
      continue;
    }

    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !/^(#{1,4}\s|\s*```|\s*~~~|\s*([-*+]|\d+[.)])\s|\s*>)/.test(lines[i]!) &&
      !isTableRow(lines[i]!)
    )
      para.push(lines[i++]!);
    if (para.length === 0) para.push(lines[i++]!);
    out.push({ kind: "para", text: para.join("\n") });
  }
  return out;
}

function blocks(src: string, color?: string): ReactNode {
  const tint = color ? { color } : null;
  return parse(src).map((b, k) => {
    switch (b.kind) {
      case "code":
        return <CodeBlock key={k} lang={b.lang} body={b.body} />;

      case "heading":
        return (
          <Text
            key={k}
            accessibilityRole="header"
            style={[
              b.level === 1 ? t.h2 : t.h3,
              s.flow,
              tint,
              { marginTop: k === 0 ? 0 : space.xs },
            ]}
          >
            {inline(b.text, color)}
          </Text>
        );

      case "list":
        return (
          <View key={k} style={{ gap: 4 }}>
            {b.items.map((it, j) => (
              <View key={j} style={s.item}>
                <Text style={[t.body, s.flow, tint, s.bullet]}>{b.ordered ? `${j + 1}.` : "\u2022"}</Text>
                <Text style={[t.body, s.flow, tint, { flex: 1 }]}>{inline(it, color)}</Text>
              </View>
            ))}
          </View>
        );

      case "quote":
        return (
          <View key={k} style={s.quote}>
            <Text style={[t.body, { color: colors.dim }]}>{inline(b.text, colors.dim)}</Text>
          </View>
        );

      case "table":
        /* Sideways rather than squeezed. A four-column table in 300 points of
           width is unreadable if every column is 75 wide; scrolling it keeps
           the numbers legible, which is the only reason the model drew a table
           in the first place. */
        return (
          <ScrollView key={k} horizontal showsHorizontalScrollIndicator={false} style={s.table}>
            <View>
              <View style={[s.tr, s.thead]}>
                {b.head.map((c, j) => (
                  <Text key={j} style={[t.label, s.cell, { color: colors.ink }]} numberOfLines={2}>
                    {c.replace(/[*`]/g, "")}
                  </Text>
                ))}
              </View>
              {b.rows.map((r, j) => (
                <View key={j} style={[s.tr, j === b.rows.length - 1 ? { borderBottomWidth: 0 } : null]}>
                  {r.map((c, n) => (
                    <Text key={n} style={[t.small, s.cell, { color: colors.ink }]}>
                      {inline(c, colors.ink)}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        );

      case "rule":
        return <View key={k} style={s.rule} />;

      case "para":
        return (
          <Text key={k} style={[t.body, s.flow, tint]}>
            {inline(b.text, color)}
          </Text>
        );
    }
  });
}

/** `code`, **bold**, *italic* and [links](https://…) inside a line. Only http(s) links become links. */
function inline(text: string, color?: string): ReactNode {
  const parts: ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(<Fragment key={k++}>{text.slice(last, m.index)}</Fragment>);
    const whole = m[0];
    if (m[1])
      parts.push(
        /* Font and size only. Taking all of t.mono pulled its lineHeight of 18
           into a line box of 22, and its muted colour into body text. A nested
           span carrying its own line metric is what makes Android lay a block
           out shorter than it paints. */
        <Text key={k++} style={[{ fontFamily: fonts.mono, fontSize: 13 }, color ? { color } : null]}>
          {whole.slice(1, -1)}
        </Text>,
      );
    else if (m[2])
      parts.push(
        <Text key={k++} style={{ fontFamily: fonts.bodySemi }}>
          {whole.slice(2, -2)}
        </Text>,
      );
    else if (m[3])
      parts.push(
        <Text key={k++} style={{ fontStyle: "italic" }}>
          {whole.slice(1, -1)}
        </Text>,
      );
    else if (m[4]) {
      const href = m[5]!;
      parts.push(
        <Text
          key={k++}
          style={{ color: colors.accent, textDecorationLine: "underline" }}
          onPress={() => void Linking.openURL(href)}
        >
          {whole.slice(1, whole.indexOf("]("))}
        </Text>,
      );
    }
    last = m.index + whole.length;
  }
  if (last < text.length) parts.push(<Fragment key={k++}>{text.slice(last)}</Fragment>);
  return parts;
}

/** A fenced block: the language, a Copy that says it copied, and the code. */
function CodeBlock({ lang, body }: { lang: string; body: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={s.code}>
      <View style={s.codeHead}>
        <Text style={[t.label, t.mono]}>{lang || "code"}</Text>
        <Pressable
          onPress={() => {
            // Set from the promise's callback, not an effect: copying is an
            // event, and React 19 refuses setState in an effect body.
            void Clipboard.setStringAsync(body).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Copy the code"
        >
          <Text style={[t.label, { color: colors.accent }]}>{copied ? "Copied" : "Copy"}</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: space.sm }}>
        <Text style={[t.mono, { fontSize: 12.5, color: colors.ink }]}>{body}</Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  /* Android measures a text block from padded font metrics, which do not
   * match the explicit lineHeight these styles set. On a line that mixes
   * fonts - a bold run inside a paragraph - the two disagree and the block
   * is laid out shorter than it draws, so the tail of a long answer paints
   * over the timestamp and the actions beneath its own bubble. Measuring
   * from the real metrics keeps it inside. */
  flow: { includeFontPadding: false },
  item: { flexDirection: "row", gap: space.sm },
  bullet: { width: 18, textAlign: "right" },
  quote: { borderLeftWidth: 2, borderLeftColor: colors.line, paddingLeft: space.md },
  rule: { height: hairline, backgroundColor: colors.line, marginVertical: space.xs },
  table: { borderWidth: hairline, borderColor: colors.line, borderRadius: radius.card, backgroundColor: colors.bg },
  tr: { flexDirection: "row", borderBottomWidth: hairline, borderBottomColor: colors.line },
  thead: { backgroundColor: colors.wash },
  cell: { minWidth: 88, maxWidth: 200, paddingHorizontal: space.sm, paddingVertical: 6 },
  code: {
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.card,
    backgroundColor: colors.bg,
    overflow: "hidden",
  },
  codeHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
    backgroundColor: colors.wash,
  },
});
