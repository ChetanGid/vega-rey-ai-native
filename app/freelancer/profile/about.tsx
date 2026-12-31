import { useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router, Stack } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Field, LargeTitle, Loading, Screen } from "../../../src/components/ui";
import { Chip, chipRow } from "../../../src/components/Sheet";
import { api, errorText, type FreelancerMe } from "../../../src/lib/api";
import { useFlash } from "../../../src/lib/flash";
import { keys } from "../../../src/lib/query";
import { colors, radius, space, type as t } from "../../../src/theme";

/* About you — what a leader reads before approving.
 *
 * Sends a patch of only these fields. Your work edits the rest of the same
 * account, and two screens that each sent the whole profile would overwrite
 * one another with whatever they happened to be holding. */
export default function About() {
  const qc = useQueryClient();
  const say = useFlash();

  const q = useQuery({ queryKey: keys.freelancerMe, queryFn: () => api.freelancerMe().then((r) => r.me) });
  const catalog = useQuery({ queryKey: keys.freelanceCatalog, queryFn: () => api.freelanceCatalog(), staleTime: 60 * 60_000 });

  const [form, setForm] = useState<FreelancerMe | null>(null);
  const me = form ?? q.data ?? null;
  const set = <K extends keyof FreelancerMe>(k: K, v: FreelancerMe[K]) =>
    setForm((f) => ({ ...((f ?? q.data) as FreelancerMe), [k]: v }));

  const save = useMutation({
    mutationFn: () =>
      api.freelancerUpdateProfile({
        fullName: me!.fullName.trim(),
        headline: me!.headline?.trim() || null,
        location: me!.location?.trim() || null,
        ...(me!.phone?.trim() && { phone: me!.phone.trim() }),
        experienceYears: me!.experienceYears,
        languages: me!.languages,
        /* The server refuses one without the other, so they travel together
           or not at all. */
        ...(me!.hourlyRate !== null && me!.rateCurrency
          ? { hourlyRate: me!.hourlyRate, rateCurrency: me!.rateCurrency }
          : {}),
      }),
    onSuccess: ({ me: fresh }) => {
      qc.setQueryData(keys.freelancerMe, fresh);
      setForm(null);
      say("Saved");
      router.back();
    },
    onError: (e) => say(errorText(e, "That did not save.")),
  });

  if (!me) return <Screen><Loading /></Screen>;

  const rateHalf = (me.hourlyRate === null) !== !me.rateCurrency;
  const ready = me.fullName.trim().length >= 2 && !rateHalf && !save.isPending;

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <LargeTitle title="About you" kicker="YOUR PROFILE" />
        <Text style={[t.small, { paddingHorizontal: space.xl, marginBottom: space.lg }]}>
          What a leader reads before approving you.
        </Text>

        <View style={{ paddingHorizontal: space.xl }}>
          <Field label="FULL NAME" value={me.fullName} onChangeText={(v) => set("fullName", v)} autoCapitalize="words" />

          <View style={{ marginTop: -space.md, marginBottom: space.lg }}>
            <Field
              label="HEADLINE"
              value={me.headline ?? ""}
              onChangeText={(v) => set("headline", v)}
              placeholder="Senior QA Engineer"
              style={{ marginBottom: 0 }}
            />
            <Text style={[t.small, { marginTop: 6 }]}>One line about what you do.</Text>
          </View>

          {/* Boxed and marked: the one field the server refuses to approve an
              account without, and the one the team sees beside every bid. */}
          <View style={{ padding: space.md, backgroundColor: colors.wash, borderRadius: radius.card, marginBottom: space.lg }}>
            <Text style={[t.label, { color: colors.accent }]}>PER HOUR · REQUIRED</Text>
            <View style={{ marginTop: 6 }}>
              <Field
                label=""
                value={me.hourlyRate === null ? "" : String(me.hourlyRate)}
                onChangeText={(v) => set("hourlyRate", v.trim() === "" ? null : Number(v.replace(/[^\d.]/g, "")))}
                keyboardType="decimal-pad"
                placeholder="1000"
                style={{ marginBottom: 0 }}
              />
            </View>
            <View style={[chipRow, { marginTop: space.md }]}>
              {(catalog.data?.rateCurrencies ?? ["INR"]).map((c) => (
                <Chip key={c} small label={c} on={me.rateCurrency === c} onPress={() => set("rateCurrency", c)} />
              ))}
            </View>
            <Text style={[t.small, { marginTop: space.sm, color: colors.ink }]}>
              Tickets are still paid in INR, at the agreed amount.
            </Text>
          </View>

          <Field
            label="MOBILE"
            value={me.phone ?? ""}
            onChangeText={(v) => set("phone", v)}
            keyboardType="phone-pad"
            placeholder="+91 98765 43210"
          />

          <Field
            label="YEARS OF EXPERIENCE"
            value={me.experienceYears === null ? "" : String(me.experienceYears)}
            onChangeText={(v) => set("experienceYears", v.trim() === "" ? null : Number(v.replace(/\D/g, "")))}
            keyboardType="number-pad"
            placeholder="6"
          />

          <Field
            label="WHERE YOU ARE"
            value={me.location ?? ""}
            onChangeText={(v) => set("location", v)}
            placeholder="Hyderabad, India"
          />

          <View style={{ marginTop: -space.md, marginBottom: space.lg }}>
            <Field
              label="LANGUAGES"
              value={me.languages.join(", ")}
              onChangeText={(v) => set("languages", v.split(",").map((x) => x.trim()).filter(Boolean))}
              placeholder="English, Hindi"
              style={{ marginBottom: 0 }}
            />
            <Text style={[t.small, { marginTop: 6 }]}>Separated by commas.</Text>
          </View>

          {rateHalf ? (
            <Text style={[t.small, { color: colors.accent, marginBottom: space.md }]}>
              Give your hourly rate with its currency, or leave both empty.
            </Text>
          ) : null}

          <Button label="Save" loading={save.isPending} disabled={!ready} onPress={() => save.mutate()} />
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}
