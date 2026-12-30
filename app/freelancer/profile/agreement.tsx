import { ScrollView, Text, View } from "react-native";
import { Stack } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, ErrorState, errorParts, LargeTitle, Loading, Screen } from "../../../src/components/ui";
import { Icon } from "../../../src/components/Icon";
import { api, errorText, fmtDay } from "../../../src/lib/api";
import { useFlash } from "../../../src/lib/flash";
import { keys } from "../../../src/lib/query";
import { colors, fonts, hairline, space, type as t } from "../../../src/theme";

/* The agreement.
 *
 * A document, not a card. The web sets it in a ~150px scroll box inside a
 * panel; a phone screen is already the scroll box, and one nested in another
 * is how you get a thing nobody reads. So it runs at reading size down the
 * page, with where you stand pinned underneath it.
 *
 * The version is the server's (catalog.ts: AGREEMENT.version). When it moves,
 * `agreement.current` goes false and a leader cannot approve the account
 * until it is accepted again — which is why the bar below is an action and
 * not just a date. */
export default function Agreement() {
  const qc = useQueryClient();
  const say = useFlash();

  const me = useQuery({ queryKey: keys.freelancerMe, queryFn: () => api.freelancerMe().then((r) => r.me) });
  const catalog = useQuery({ queryKey: keys.freelanceCatalog, queryFn: () => api.freelanceCatalog(), staleTime: 60 * 60_000 });

  const accept = useMutation({
    mutationFn: () => api.freelancerAcceptAgreement(catalog.data!.agreement.version),
    onSuccess: async () => {
      say("Accepted");
      const { me: fresh } = await api.freelancerMe();
      qc.setQueryData(keys.freelancerMe, fresh);
    },
    onError: (e) => say(errorText(e, "That did not go through.")),
  });

  if (me.isPending || catalog.isPending) return <Screen><Loading /></Screen>;
  if (catalog.isError || !catalog.data) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
        <ErrorState message={errorText(catalog.error)} {...errorParts(catalog.error)} onRetry={() => void catalog.refetch()} />
      </Screen>
    );
  }

  const { agreement } = catalog.data;
  const signed = me.data?.agreement.current === true;

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <ScrollView contentContainerStyle={{ paddingBottom: space.xl }}>
        <LargeTitle title={agreement.title} kicker={`VERSION ${agreement.version.toUpperCase()}`} />

        <View style={{ paddingHorizontal: space.xl }}>
          {agreement.sections.map((c) => (
            <View key={c.heading} style={{ marginBottom: space.lg }}>
              <Text style={{ fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20, color: colors.ink }}>
                {c.heading}
              </Text>
              <Text style={{ fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.ink, marginTop: 3 }}>
                {c.body}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>

      <View
        style={{
          padding: space.lg,
          paddingBottom: space.xl,
          borderTopWidth: hairline,
          borderTopColor: colors.line,
          backgroundColor: colors.surface,
        }}
      >
        {signed ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
            <Icon name="tick" size={20} color={colors.ok} />
            <View style={{ flex: 1 }}>
              <Text style={t.h3}>You accepted this version</Text>
              <Text style={[t.small, { marginTop: 1 }]}>
                {me.data?.agreement.acceptedAt ? `${fmtDay(me.data.agreement.acceptedAt)}. ` : ""}
                A new version asks again.
              </Text>
            </View>
          </View>
        ) : (
          <>
            <Text style={[t.small, { marginBottom: space.md }]}>
              {me.data?.agreement.version
                ? `You accepted version ${me.data.agreement.version}. This one has changed.`
                : "A leader cannot approve you until this is accepted."}
            </Text>
            <Button
              label="Accept it"
              loading={accept.isPending}
              onPress={() => accept.mutate()}
            />
          </>
        )}
      </View>
    </Screen>
  );
}
