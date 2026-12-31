import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router, Stack } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Field, LargeTitle, Loading, Screen } from "../../../src/components/ui";
import { Chip, chipRow } from "../../../src/components/Sheet";
import { api, errorText, type FreelancerMe } from "../../../src/lib/api";
import { useFlash } from "../../../src/lib/flash";
import { keys } from "../../../src/lib/query";
import { colors, space, type as t } from "../../../src/theme";

const BIO_MAX = 1000;

/* Your work — the rest of what a leader reads, and what you want to be sent.
 *
 * Changing the categories changes the board, not your approval: the server
 * keeps an approved account approved and lets a leader adjust the list
 * afterwards. The copy says that, because "work you want" reads like a wish
 * and is in fact a filter. */
export default function Work() {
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
        bio: me!.bio?.trim() || null,
        skills: me!.skills,
        requestedCategories: me!.requestedCategories,
        portfolioUrl: me!.portfolioUrl?.trim() || null,
        linkedinUrl: me!.linkedinUrl?.trim() || null,
        githubUrl: me!.githubUrl?.trim() || null,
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

  /* The server takes https:// only, and says so. Catching it here saves a
     round trip for the commonest mistake: pasting a bare domain. */
  const badLink = [me.portfolioUrl, me.linkedinUrl, me.githubUrl].some(
    (u) => !!u?.trim() && !/^https:\/\//i.test(u.trim()),
  );

  const toggle = (id: string) =>
    set(
      "requestedCategories",
      me.requestedCategories.includes(id)
        ? me.requestedCategories.filter((x) => x !== id)
        : [...me.requestedCategories, id],
    );

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <LargeTitle title="Your work" kicker="YOUR PROFILE" />

        <View style={{ paddingHorizontal: space.xl, marginTop: space.md }}>
          <View style={{ flexDirection: "row", alignItems: "baseline" }}>
            <Text style={[t.label, { flex: 1 }]}>SHORT BIO</Text>
            <Text style={[t.small, { color: (me.bio ?? "").length > BIO_MAX ? colors.accent : colors.dim }]}>
              {(me.bio ?? "").length} / {BIO_MAX}
            </Text>
          </View>
          <Field
            label=""
            value={me.bio ?? ""}
            onChangeText={(v) => set("bio", v)}
            multiline
            placeholder="What you do, and what you are good at."
            style={{ minHeight: 104, marginBottom: space.lg }}
          />

          <View style={{ marginTop: -space.md, marginBottom: space.lg }}>
            <Field
              label="SKILLS"
              value={me.skills.join(", ")}
              onChangeText={(v) => set("skills", v.split(",").map((x) => x.trim()).filter(Boolean))}
              placeholder="java, sql, rest api"
              autoCapitalize="none"
              style={{ marginBottom: 0 }}
            />
            <Text style={[t.small, { marginTop: 6 }]}>Separated by commas.</Text>
          </View>

          <Field
            label="LINKEDIN"
            value={me.linkedinUrl ?? ""}
            onChangeText={(v) => set("linkedinUrl", v)}
            placeholder="https://linkedin.com/in/…"
            autoCapitalize="none"
            keyboardType="url"
          />
          <Field
            label="GITHUB"
            value={me.githubUrl ?? ""}
            onChangeText={(v) => set("githubUrl", v)}
            placeholder="https://github.com/…"
            autoCapitalize="none"
            keyboardType="url"
          />
          <Field
            label="PORTFOLIO"
            value={me.portfolioUrl ?? ""}
            onChangeText={(v) => set("portfolioUrl", v)}
            placeholder="https://"
            autoCapitalize="none"
            keyboardType="url"
          />

          <Text style={t.label}>WORK YOU WANT</Text>
        </View>

        {/* Twelve categories wrap to four rows and push Save off the screen,
            so they scroll sideways — as every other chip row in the app does. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[chipRow, { paddingHorizontal: space.xl, paddingTop: space.sm }]}
        >
          {(catalog.data?.categories ?? []).map((c) => (
            <Chip
              key={c.id}
              small
              label={c.label}
              on={me.requestedCategories.includes(c.id)}
              onPress={() => toggle(c.id)}
            />
          ))}
        </ScrollView>

        <View style={{ paddingHorizontal: space.xl, marginTop: space.sm }}>
          <Text style={[t.small, { marginBottom: space.lg }]}>
            Saving this changes the tickets you see. A leader can still adjust it.
          </Text>

          {badLink ? (
            <Text style={[t.small, { color: colors.accent, marginBottom: space.md }]}>
              Links have to start with https://.
            </Text>
          ) : null}

          <Button
            label="Save"
            loading={save.isPending}
            disabled={badLink || (me.bio ?? "").length > BIO_MAX || save.isPending}
            onPress={() => save.mutate()}
          />
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}
