import { useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button, ErrorState, errorParts, Field, LargeTitle, Screen, Skeleton } from "../../../src/components/ui";
import { api, errorText, fmtDay } from "../../../src/lib/api";
import { colors, radius, space, type as t } from "../../../src/theme";

/* Taking up an invite.
 *
 * A leader invites a freelancer by email and passes on a link. The link is
 * read before anything is typed: it says who it is for and from which
 * company, because making an account for a company you cannot name is how
 * people get talked into making them.
 *
 * The email is fixed — it is what the invite is for, and the server ignores
 * anything else — so it is shown rather than offered as a field.
 *
 * It ends where signing up ends: at the authenticator. An invited account is
 * still PENDING until a leader approves it.
 */
export default function AcceptInvite() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [filled, setFilled] = useState(false);

  const info = useQuery({
    queryKey: ["invite", token],
    queryFn: () => api.inviteInfo(token),
    enabled: !!token,
    retry: false,
  });

  // The name the inviter typed, if they typed one. Seeded once.
  if (!filled && info.data) {
    setFilled(true);
    if (info.data.fullName) setFullName(info.data.fullName);
  }

  const accept = useMutation({
    mutationFn: () => api.acceptInvite(token, { fullName: fullName.trim(), password }),
    onSuccess: (step) => {
      router.replace({
        pathname: "/(auth)/sign-up/authenticator",
        params: { enrollToken: step.enrollToken, secret: step.secret, uri: step.otpauthUri },
      });
    },
    onError: (e) => setError(errorText(e, "That invite could not be taken up.")),
  });

  function go() {
    if (fullName.trim().length < 2) return setError("Give your full name.");
    if (password.length < 6) return setError("Use at least six characters.");
    if (password !== confirm) return setError("Those two passwords are not the same.");
    setError(null);
    accept.mutate();
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        {info.isPending ? (
          <Skeleton rows={4} right={false} />
        ) : info.isError || !info.data ? (
          /* An invite is used once and runs out. Both look the same from
             here, and the server's own words say which. */
          <ErrorState
            message={errorText(info.error, "That invite is no longer open.")}
            {...errorParts(info.error)}
            onRetry={() => void info.refetch()}
          />
        ) : (
          <>
            <LargeTitle title={`Join ${info.data.company}`} kicker="STEP 1 OF 2" />
            <Text style={[t.body, { paddingHorizontal: space.xl }]}>
              Your account first, then your authenticator. A leader reviews you before the board opens.
            </Text>
            <View style={s_box}>
              <Text style={t.label}>INVITED</Text>
              <Text style={[t.h3, { marginTop: 2 }]}>{info.data.email}</Text>
              <Text style={[t.small, { marginTop: 2 }]}>
                This invite runs out {fmtDay(info.data.expiresAt)}. The address cannot be changed.
              </Text>
            </View>

            <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg }}>
              <Field
                label="YOUR FULL NAME"
                value={fullName}
                onChangeText={setFullName}
                placeholder="As you want it on your bids"
                autoCapitalize="words"
              />
              <Field
                label="A PASSWORD"
                value={password}
                onChangeText={setPassword}
                placeholder="At least six characters"
                secureTextEntry
                autoCapitalize="none"
              />
              <Field
                label="CONFIRM IT"
                value={confirm}
                onChangeText={setConfirm}
                placeholder="Again"
                secureTextEntry
                autoCapitalize="none"
              />
            </View>

            {error ? (
              <View style={s_trouble}>
                <Text style={[t.small, { color: colors.warn }]}>{error}</Text>
              </View>
            ) : null}

            <View style={{ paddingHorizontal: space.xl, marginTop: space.lg }}>
              <Button label="Create my account" loading={accept.isPending} onPress={go} />
            </View>
          </>
        )}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const s_box = {
  marginHorizontal: space.xl,
  marginTop: space.lg,
  padding: space.md,
  backgroundColor: colors.wash,
  borderRadius: radius.card,
};

const s_trouble = {
  marginHorizontal: space.xl,
  marginTop: space.lg,
  padding: space.sm,
  backgroundColor: colors.warnWash,
  borderRadius: radius.button,
};
