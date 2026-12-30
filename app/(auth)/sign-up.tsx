import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack } from "expo-router";
import * as Haptics from "expo-haptics";
import { LargeTitle, Screen } from "../../src/components/ui";
import { Icon, type IconName } from "../../src/components/Icon";
import { colors, hairline, radius, space, type as t } from "../../src/theme";

/* Create an account — the chooser.
 *
 * Three doors, and the server knows two of them as one field: /auth/signup
 * takes `kind` as PERSONAL or ORGANIZATION. The third is not a kind at all —
 * a freelancer account is made by its own endpoint under /freelancer, and has
 * to enrol an authenticator before it can be used. So it is a longer road, not
 * someone else's: it is three screens here, the same as it is on the website.
 *
 * The choice is hard to undo: it decides whether you get a one-person
 * workspace or a company with departments, and which industry that company
 * joins. The copy says so, because the app cannot offer to change it later. */

type Door = { key: string; icon: IconName; name: string; body: string; go: () => void };

const DOORS: Door[] = [
  {
    key: "personal",
    icon: "person",
    name: "Just me",
    body: "Ask anything and get answers made for the work you do.",
    go: () => router.push("/(auth)/sign-up/personal"),
  },
  {
    key: "organization",
    icon: "building",
    name: "My company",
    body: "Your team, your tasks, and answers tuned to the field you work in.",
    go: () => router.push("/(auth)/sign-up/organization"),
  },
  {
    key: "freelancer",
    icon: "briefcase",
    name: "As a freelancer",
    body: "Find paid work from teams already on Vega Rey. Three steps, and an authenticator app at the second.",
    go: () => router.push("/(auth)/sign-up/freelancer"),
  },
];

export default function SignUp() {
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: space.xl }}>
        <LargeTitle title="Create an account" kicker="NEW ACCOUNT" />
        <Text style={[t.small, { paddingHorizontal: space.xl }]}>
          How would you like to use Vega Rey? This decides what the app opens on, and it is not easy to change later.
        </Text>

        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl, gap: space.md }}>
          {DOORS.map((d) => (
            <Pressable
              key={d.key}
              accessibilityRole="button"
              accessibilityLabel={`${d.name}. ${d.body}`}
              onPress={() => {
                void Haptics.selectionAsync();
                d.go();
              }}
              style={({ pressed }) => [s.card, pressed ? s.pressed : null]}
            >
              <Icon name={d.icon} size={24} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={t.h3}>{d.name}</Text>
                <Text style={[t.small, { marginTop: 3 }]}>{d.body}</Text>
              </View>
              <Icon name="chevron" size={20} color={colors.dim} />
            </Pressable>
          ))}
        </View>

        <View style={{ flexGrow: 1 }} />

        <Pressable
          accessibilityRole="link"
          onPress={() => router.replace("/(auth)/sign-in")}
          style={{ marginTop: space.xl, paddingHorizontal: space.xl }}
        >
          <Text style={[t.small, { textAlign: "center" }]}>
            Already have an account? <Text style={s.link}>Sign in</Text>
          </Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.md,
    padding: 14,
    backgroundColor: colors.surface,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.card,
  },
  pressed: { backgroundColor: colors.wash },
  link: { color: colors.accent, fontFamily: "Inter_600SemiBold" },
});
