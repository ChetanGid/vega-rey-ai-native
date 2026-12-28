import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Button, Field } from "./ui";
import { Chip, chipRow, Sheet, sheetInput } from "./Sheet";
import { errorText, type Industry } from "../lib/api";
import { useFlash } from "../lib/flash";
import { canManageOrg, ministerOf, useIndustries, useOrgActions } from "../lib/org";
import { useAuth } from "../lib/auth";
import { colors, space, type as t } from "../theme";

/* Workflow 19, step 3 — a new owner.
 *
 * Two fields are required and four are not, and the sheet says which rather
 * than asking for six things flat. The server is looser than this: measured,
 * POST /org/owners accepts a one-character name and a name that already
 * exists. Neither is a useful owner, so the two-character floor and the
 * duplicate warning are enforced here, where somebody can still change their
 * mind, rather than left to a list that quietly grows two "Acme Holdings". */
export function NewOwner({
  visible,
  onClose,
  onAdded,
  existing,
}: {
  visible: boolean;
  onClose: () => void;
  onAdded: () => void;
  /** The names already on file, to warn about a second one. */
  existing: string[];
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="New owner" subtitle="A client who owns companies.">
      {visible ? <Body onClose={onClose} onAdded={onAdded} existing={existing} /> : null}
    </Sheet>
  );
}

function Body({
  onClose,
  onAdded,
  existing,
}: {
  onClose: () => void;
  onAdded: () => void;
  existing: string[];
}) {
  const { me } = useAuth();
  const industries = useIndustries();
  const { addOwner } = useOrgActions();

  const say = useFlash();
  const [type, setType] = useState<"business" | "individual">("business");
  const [name, setName] = useState("");
  const [industryId, setIndustryId] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [source, setSource] = useState("");
  const [extra, setExtra] = useState(false);

  /* A minister may only add to their own industries; the founder to any. The
     server checks the same thing and answers 403, so narrowing the list here
     is not the gate, only the courtesy of not offering a refusal. */
  const mine = ministerOf(me);
  const choosable = useMemo(
    () =>
      (industries.data?.industries ?? []).filter(
        (i: Industry) => i.isActive && (me?.isFounder || mine.includes(i.id)),
      ),
    [industries.data, me?.isFounder, mine],
  );

  const clean = name.trim();
  const taken = existing.some((n) => n.toLowerCase() === clean.toLowerCase());
  const ready = clean.length >= 2 && !!industryId;

  if (!canManageOrg(me)) {
    return <Text style={[t.small, { paddingBottom: space.lg }]}>Only the Founder and ministers add owners.</Text>;
  }

  return (
    <ScrollView style={{ maxHeight: 460 }} keyboardShouldPersistTaps="handled">
      <View style={chipRow}>
        <Chip label="A business" on={type === "business"} onPress={() => setType("business")} small />
        <Chip label="A person" on={type === "individual"} onPress={() => setType("individual")} small />
      </View>

      <View style={{ height: space.md }} />
      <Field
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="Acme Holdings"
        maxLength={200}
        autoFocus
        style={sheetInput}
      />

      <Text style={[t.label, { marginBottom: 6 }]}>Industry</Text>
      {industries.isPending ? (
        <Text style={[t.small, { marginBottom: space.lg }]}>Reading the industries…</Text>
      ) : choosable.length === 0 ? (
        <Text style={[t.small, { marginBottom: space.lg }]}>
          There is no industry you can add an owner to.
        </Text>
      ) : (
        <View style={[chipRow, { marginBottom: space.lg }]}>
          {choosable.map((i) => (
            <Chip key={i.id} label={i.name} on={industryId === i.id} onPress={() => setIndustryId(i.id)} small />
          ))}
        </View>
      )}

      {/* The four optional fields stay folded away. Nothing refuses the owner
          without them, and six fields open at once reads as six demands. */}
      {extra ? (
        <>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="Optional"
            keyboardType="email-address"
            autoCapitalize="none"
            style={sheetInput}
          />
          <Field
            label="Phone"
            value={phone}
            onChangeText={setPhone}
            placeholder="Optional"
            keyboardType="phone-pad"
            style={sheetInput}
          />
          <Field label="Country" value={country} onChangeText={setCountry} placeholder="Optional" style={sheetInput} />
          <Field
            label="Where they came from"
            value={source}
            onChangeText={setSource}
            placeholder="A referral, Instagram…"
            style={sheetInput}
          />
        </>
      ) : (
        <View style={{ marginBottom: space.lg }}>
          <Button label="Add contact details" variant="quiet" onPress={() => setExtra(true)} />
          <Text style={[t.small, { marginTop: 6 }]}>Email, phone, country and where they came from. All optional.</Text>
        </View>
      )}

      {taken ? (
        <Text style={[t.small, { color: colors.accent, marginBottom: space.sm }]}>
          There is already an owner called “{clean}”. The server will take a second one; it will not tell them apart.
        </Text>
      ) : null}
      {addOwner.isError ? (
        <Text style={[t.small, { color: colors.accent, marginBottom: space.sm }]}>{errorText(addOwner.error)}</Text>
      ) : null}

      <Button
        label={clean.length < 2 ? "Give the owner a name" : !industryId ? "Pick an industry" : "Add the owner"}
        icon="tick"
        disabled={!ready}
        loading={addOwner.isPending}
        onPress={() => {
          const opt = (v: string) => (v.trim() ? v.trim() : undefined);
          addOwner.mutate(
            {
              ownerType: type,
              name: clean,
              industryId,
              email: opt(email),
              phone: opt(phone),
              country: opt(country),
              source: opt(source),
            },
            {
              onSuccess: () => {
                say(`${clean} added as an owner`);
                onAdded();
                onClose();
              },
            },
          );
        }}
      />
      <View style={{ height: space.md }} />
    </ScrollView>
  );
}
