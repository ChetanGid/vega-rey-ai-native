import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Button, Field } from "./ui";
import { Chip, chipRow, Sheet, sheetInput } from "./Sheet";
import { errorText, type Industry } from "../lib/api";
import { useFlash } from "../lib/flash";
import { canManageOrg, ministerOf, useIndustries, useOrgActions, useOwners } from "../lib/org";
import { useAuth } from "../lib/auth";
import { colors, space, type as t } from "../theme";

/* Workflow 19, step 5 — a new company.
 *
 * Three fields, one of them optional. The owner list is filtered to the
 * chosen industry because the server refuses the mismatch outright:
 * "The owner belongs to another industry than the company's."
 *
 * A duplicate name in the same industry is a real 409 here (unlike owners):
 * COMPANY_NAME_TAKEN, "A company with that name already exists in this
 * industry." It is shown where the Create button is rather than as a banner
 * at the top, so it is read before the next tap. */
export function NewCompany({
  visible,
  onClose,
  onAdded,
  initialIndustryId,
}: {
  visible: boolean;
  onClose: () => void;
  onAdded: () => void;
  initialIndustryId?: string;
}) {
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="New company"
      subtitle="It sits under one industry and may have an owner."
    >
      {visible ? <Body onClose={onClose} onAdded={onAdded} initialIndustryId={initialIndustryId} /> : null}
    </Sheet>
  );
}

function Body({
  onClose,
  onAdded,
  initialIndustryId,
}: {
  onClose: () => void;
  onAdded: () => void;
  initialIndustryId?: string;
}) {
  const { me } = useAuth();
  const industries = useIndustries();
  const { addCompany } = useOrgActions();

  const mine = ministerOf(me);
  const choosable = useMemo(
    () =>
      (industries.data?.industries ?? []).filter(
        (i: Industry) => i.isActive && (me?.isFounder || mine.includes(i.id)),
      ),
    [industries.data, me?.isFounder, mine],
  );

  const say = useFlash();
  const [industryId, setIndustryId] = useState(initialIndustryId ?? "");
  const [name, setName] = useState("");
  const [ownerId, setOwnerId] = useState<string | null>(null);

  // Only loaded for people who may create: for anyone else the owners list is
  // empty anyway, and asking for it would be a request that answers nothing.
  const owners = useOwners("", canManageOrg(me));
  const forIndustry = (owners.data?.owners ?? []).filter((o) => !o.industryId || o.industryId === industryId);

  const clean = name.trim();
  const ready = !!industryId && clean.length >= 2;

  if (!canManageOrg(me)) {
    return <Text style={[t.small, { paddingBottom: space.lg }]}>Only the Founder and ministers add companies.</Text>;
  }

  return (
    <ScrollView style={{ maxHeight: 460 }} keyboardShouldPersistTaps="handled">
      <Text style={[t.label, { marginBottom: 6 }]}>Industry</Text>
      {industries.isPending ? (
        <Text style={[t.small, { marginBottom: space.lg }]}>Reading the industries…</Text>
      ) : (
        <View style={[chipRow, { marginBottom: space.lg }]}>
          {choosable.map((i) => (
            <Chip
              key={i.id}
              label={i.name}
              on={industryId === i.id}
              onPress={() => {
                setIndustryId(i.id);
                // The owner belonged to the industry that was picked before.
                setOwnerId(null);
              }}
              small
            />
          ))}
        </View>
      )}

      <Field
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="Acme Payments"
        maxLength={150}
        style={sheetInput}
      />

      {forIndustry.length ? (
        <>
          <Text style={[t.label, { marginBottom: 6 }]}>Owner</Text>
          <View style={[chipRow, { marginBottom: 6 }]}>
            <Chip label="No owner" on={ownerId === null} onPress={() => setOwnerId(null)} small />
            {forIndustry.map((o) => (
              <Chip key={o.id} label={o.name} on={ownerId === o.id} onPress={() => setOwnerId(o.id)} small />
            ))}
          </View>
          <Text style={[t.small, { marginBottom: space.lg }]}>Optional, and only owners of this industry.</Text>
        </>
      ) : null}

      {addCompany.isError ? (
        <Text style={[t.small, { color: colors.accent, marginBottom: space.sm }]}>{errorText(addCompany.error)}</Text>
      ) : null}

      <Button
        label={!industryId ? "Pick an industry" : clean.length < 2 ? "Give the company a name" : "Create it"}
        icon="tick"
        disabled={!ready}
        loading={addCompany.isPending}
        onPress={() =>
          addCompany.mutate(
            { industryId, name: clean, ...(ownerId ? { ownerId } : {}) },
            {
              onSuccess: () => {
                /* No delete endpoint for a company, so no Undo is offered —
                   a bar that promises one and then fails is worse than none. */
                say(`${clean} added — add its departments next`);
                onAdded();
                onClose();
              },
            },
          )
        }
      />
      <Text style={[t.small, { marginTop: space.sm, textAlign: "center" }]}>
        Next, add its departments — each gets a token wallet — and its people, then make one of them its CEO.
      </Text>
      <View style={{ height: space.md }} />
    </ScrollView>
  );
}
