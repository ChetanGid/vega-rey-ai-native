import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { api, type Candidate } from "../lib/api";
import { keys } from "../lib/query";
import { colors, hairline, radius, space, type as t } from "../theme";

/* The @ picker — GET /mentions.
 *
 * Typing "@" in a question is how it gets sent to a person instead of to a
 * model. The app has told people to do that since workflow 1 and has never
 * helped them: the endpoint existed in api.ts and nothing called it, so you
 * had to already know the exact spelling of a colleague's name.
 *
 * The server answers three different questions depending on what follows
 * the @, and it says which one it answered in `searchedBy`:
 *
 *   nothing     your department tree, then the leaders, then the rest
 *   a name      anyone in the company whose name contains it
 *   a title     everyone holding a designation that starts with it
 *
 * The third takes precedence over the second, and that is worth showing
 * rather than hiding. Measured: "@pri" answers `designation` with nobody in
 * it, because "Principal Engineer" starts with "Pri" and nobody holds it —
 * so a picker that just said "no matches" would be telling someone to
 * retype a name that was never being searched for. "@priy" is a name again
 * and finds Priya. */

/** The "@word" at the end of the text, or null if the cursor is not in one. */
export function mentionQuery(text: string): string | null {
  return /(^|\s)@([\w.-]*)$/.exec(text)?.[2] ?? null;
}

/** Put the chosen name where the half-typed one was. */
export function withMention(text: string, fullName: string) {
  return text.replace(/@([\w.-]*)$/, `@${fullName} `);
}

/**
 * Watches the text and fetches candidates while it ends in an "@…".
 *
 * `enabled` is how the caller says the model in front of them takes
 * mentions at all — only VEGA_REY does — so the list never appears on a
 * chat where picking somebody would do nothing.
 */
export function useMentions(text: string, enabled = true) {
  const q = mentionQuery(text);
  const [settled, setSettled] = useState<string | null>(null);

  /* Debounced in state rather than in the query, so a half-typed name does
     not get its own cache entry and its own round trip. The setState is in
     the timer callback, which is not what set-state-in-effect forbids —
     clearing it synchronously when the @ goes away is, so it is not
     cleared. `open` below reads the live `q`, so a stale `settled` shows
     nothing; it only means the last list stays warm in the cache, which is
     what you want when somebody backspaces over an @ and types it again. */
  useEffect(() => {
    if (q === null) return;
    const id = setTimeout(() => setSettled(q), 150);
    return () => clearTimeout(id);
  }, [q]);

  const res = useQuery({
    queryKey: keys.mentions(settled ?? ""),
    queryFn: () => api.mentions(settled ?? ""),
    enabled: enabled && settled !== null,
    staleTime: 60_000,
  });

  return {
    /* Shown only while the text still ends in the "@…" the answer was
       loaded for — otherwise the list lingers under a sentence that has
       moved on. */
    open: enabled && q !== null && settled === q,
    query: q,
    loading: res.isPending && settled !== null,
    people: res.data?.people ?? [],
    searchedBy: res.data?.searchedBy ?? null,
  };
}

/** The list that sits above the box. */
export function MentionStrip({
  query,
  people,
  searchedBy,
  loading,
  onPick,
}: {
  query: string | null;
  people: Candidate[];
  searchedBy: string | null;
  loading: boolean;
  onPick: (p: Candidate) => void;
}) {
  return (
    <View style={s.wrap}>
      <Text style={[t.label, s.head]}>{headline(query, searchedBy, people.length, loading)}</Text>
      {people.length ? (
        <ScrollView style={s.list} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          {people.slice(0, 12).map((p, i) => (
            <Pressable
              key={p.id}
              onPress={() => onPick(p)}
              style={[s.row, i === 0 ? null : s.rowNext]}
              accessibilityRole="button"
              accessibilityLabel={`Send it to ${p.fullName}, ${p.designation}`}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={t.body} numberOfLines={1}>
                  {p.fullName}
                </Text>
                <Text style={t.small} numberOfLines={1}>
                  {[p.designation, p.departments[0]].filter(Boolean).join(" · ")}
                </Text>
              </View>
              {p.group && p.group !== "company" ? <Text style={t.label}>{GROUP[p.group]}</Text> : null}
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const GROUP: Record<string, string> = {
  department: "YOUR TEAM",
  leader: "LEADER",
  designation: "BY TITLE",
  company: "",
};

/* The one line above the list. It names what was searched, because the
   three searches fail in different ways and only one of them is fixed by
   typing more. */
function headline(query: string | null, by: string | null, n: number, loading: boolean) {
  if (loading) return "Looking…";
  if (n === 0) {
    if (by === "designation") return `Nobody holds a title starting with “${query}”`;
    if (by === "name") return `No one here is called “${query}”`;
    return "Nobody is free to take this right now";
  }
  if (by === "designation") return `By title · ${query}`;
  if (by === "name") return `Matching “${query}”`;
  return "Send it to a person instead";
}

const s = StyleSheet.create({
  wrap: {
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    borderRadius: radius.card,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  head: { paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: 6 },
  /* Capped so the list never pushes the box it belongs to off the screen. */
  list: { maxHeight: 190 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md },
  rowNext: { borderTopWidth: hairline, borderTopColor: colors.line },
});
