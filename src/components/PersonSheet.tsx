import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Button } from "./ui";
import { Sheet, sheetInput } from "./Sheet";
import { errorText, type RoutedPerson } from "../lib/api";
import { usePeopleSearch } from "../lib/routed";
import { colors, fonts, hairline, space, type as t } from "../theme";

/* Pick a person, add a note, do the thing.
 *
 * Workflows 8 and 9 both need this: forwarding a routed request and
 * overriding the Agent's routing are the same sheet with a different verb,
 * which is exactly what the board drew. The list is GET /agent/people —
 * with no search term the server returns only heads and leaders, which is
 * the board's "leads are listed first" done server-side; typing searches
 * every active person by name or login. */
export function PersonSheet({
  visible,
  onClose,
  onPick,
  busy,
  error,
  title,
  subtitle,
  verb,
  notePlaceholder,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (employeId: string, note?: string) => void;
  busy: boolean;
  error: string | null;
  title: string;
  subtitle: string;
  verb: string;
  notePlaceholder: string;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} locked={busy} title={title} subtitle={subtitle}>
      {/* Mounted only while open, so the search starts empty every time and a
          person picked last time is not still selected. */}
      {visible ? (
        <Body
          onPick={onPick}
          onCancel={onClose}
          busy={busy}
          error={error}
          verb={verb}
          notePlaceholder={notePlaceholder}
        />
      ) : null}
    </Sheet>
  );
}

function Body({
  onPick,
  onCancel,
  busy,
  error,
  verb,
  notePlaceholder,
}: {
  onPick: (employeId: string, note?: string) => void;
  onCancel: () => void;
  busy: boolean;
  error: string | null;
  verb: string;
  notePlaceholder: string;
}) {
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<RoutedPerson | null>(null);
  const [note, setNote] = useState("");
  const people = usePeopleSearch(term);
  const list = people.data?.people ?? [];

  return (
    <View>
      <Text style={[t.label, { marginBottom: 6 }]}>Search by name</Text>
      <TextInput
        value={term}
        onChangeText={(v) => {
          setTerm(v);
          setPicked(null);
        }}
        placeholder="Start typing a name"
        placeholderTextColor={colors.dim}
        autoCapitalize="none"
        editable={!busy}
        style={sheetInput}
      />

      <View style={st.list}>
        {people.isPending ? (
          <Text style={[t.small, { padding: space.md }]}>Looking…</Text>
        ) : people.isError ? (
          <Text style={[t.small, { padding: space.md, color: colors.accent }]}>
            {errorText(people.error)}
          </Text>
        ) : list.length === 0 ? (
          <Text style={[t.small, { padding: space.md }]}>Nobody by that name.</Text>
        ) : (
          list.slice(0, 8).map((p) => (
            <Pressable
              key={p.id}
              onPress={() => setPicked(p)}
              disabled={busy}
              style={[st.person, picked?.id === p.id ? st.personOn : null]}
              accessibilityRole="button"
            >
              <Text style={[t.body, { fontFamily: fonts.bodySemi }]}>{p.fullName}</Text>
              <Text style={t.small}>
                {p.designation}
                {p.department ? ` · ${p.department}` : ""}
              </Text>
            </Pressable>
          ))
        )}
      </View>

      <Text style={[t.label, { marginTop: space.md, marginBottom: 6 }]}>
        Note for them (optional)
      </Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder={notePlaceholder}
        placeholderTextColor={colors.dim}
        multiline
        editable={!busy}
        /* The server takes 300; stopping here means the note is never
           silently cut. */
        maxLength={300}
        style={st.note}
      />

      {error ? (
        <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text>
      ) : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label={picked ? `${verb} to ${picked.fullName}` : `${verb} to…`}
          disabled={!picked}
          loading={busy}
          onPress={() => picked && onPick(picked.id, note.trim() || undefined)}
        />
        <Button variant="quiet" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

const st = {
  list: { borderWidth: hairline, borderColor: colors.line, marginTop: space.md },
  person: {
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  personOn: { backgroundColor: colors.wash },
  note: {
    borderWidth: hairline,
    borderColor: colors.line,
    padding: space.md,
    minHeight: 64,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    textAlignVertical: "top" as const,
  },
};
