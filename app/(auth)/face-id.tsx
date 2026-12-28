import { useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import { router } from "expo-router";
import * as LocalAuthentication from "expo-local-authentication";
import * as Haptics from "expo-haptics";
import { Button, Loading, Screen } from "../../src/components/ui";
import { Icon } from "../../src/components/Icon";
import { useAuth } from "../../src/lib/auth";
import { colors, fonts, space, type as t } from "../../src/theme";

/* Workflow 4, step 2 — offer Face ID.
 *
 * Offered after the first successful sign-in and never before, because until
 * there is a session in the keychain there is nothing for Face ID to unlock.
 * (That is also why the sign-in screen has no "Use Face ID" button, whatever
 * the board drew.)
 *
 * Refusable, and refusing costs nothing: it is a lock on a session this device
 * already holds, not a second factor. The answer is remembered so the offer
 * does not come back every launch — More keeps the switch for changing it.
 *
 * Nothing here is an API call. The sensor is the phone's, the flag is local,
 * and no part of this reaches the server. */
export default function FaceIdOffer() {
  const { setBiometricEnabled, markBiometricAsked } = useAuth();
  const [kind, setKind] = useState<"face" | "fingerprint" | null>(null);
  const [busy, setBusy] = useState(false);

  /* What the phone actually has. Calling it Face ID on a device with a
     fingerprint reader is a promise the hardware cannot keep. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [hasHardware, enrolled, types] = await Promise.all([
          LocalAuthentication.hasHardwareAsync(),
          LocalAuthentication.isEnrolledAsync(),
          LocalAuthentication.supportedAuthenticationTypesAsync(),
        ]);
        if (cancelled) return;
        /* No sensor, or none enrolled: there is nothing to offer, so skip the
           screen rather than show one whose only honest button is "Not now". */
        if (!hasHardware || !enrolled) {
          markBiometricAsked();
          router.replace("/(tabs)");
          return;
        }
        setKind(
          types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)
            ? "face"
            : "fingerprint",
        );
      } catch {
        if (cancelled) return;
        markBiometricAsked();
        router.replace("/(tabs)");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [markBiometricAsked]);

  if (kind === null) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }

  const name = kind === "face" ? "Face ID" : "your fingerprint";
  const Name = kind === "face" ? "Face ID" : "Fingerprint";

  async function turnOn() {
    setBusy(true);
    try {
      /* Prove the sensor works before promising it will. Turning the switch on
         for a sensor that then fails would lock someone out of their own
         session on the next launch. */
      const r = await LocalAuthentication.authenticateAsync({
        promptMessage: `Turn on ${Name} for Vega Rey`,
        fallbackLabel: "Use passcode",
      });
      if (!r.success) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setBusy(false);
        return;
      }
      setBiometricEnabled(true);
      markBiometricAsked();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace("/(tabs)");
    } catch {
      setBusy(false);
    }
  }

  function notNow() {
    markBiometricAsked();
    router.replace("/(tabs)");
  }

  return (
    <Screen>
      <View style={{ flex: 1, padding: space.xl, paddingTop: space.xxl, alignItems: "center" }}>
        <View style={st.badge}>
          <Icon name={kind === "face" ? "faceId" : "lock"} size={36} color={colors.accent} />
        </View>

        <Text
          style={[
            t.h1,
            {
              fontFamily: fonts.display,
              fontSize: 26,
              lineHeight: 32,
              textAlign: "center",
              marginTop: space.xl,
            },
          ]}
        >
          Use {name} to unlock
        </Text>

        <Text style={[t.small, { textAlign: "center", marginTop: space.md, lineHeight: 20 }]}>
          Your session stays on this device. Vega Rey never stores your password, and{" "}
          {kind === "face" ? "Face ID data" : "your fingerprint"} never leaves the phone.
        </Text>

        <View style={st.note}>
          <Icon name="lock" size={16} color={colors.accent} />
          <Text style={[t.small, { flex: 1, lineHeight: 18 }]}>
            {Platform.OS === "android"
              ? "Android shows its own prompt — same flow, system wording."
              : "Declining changes nothing you can do; it only means the app opens without asking."}
          </Text>
        </View>

        <View style={{ marginTop: "auto", alignSelf: "stretch" }}>
          <Button label={`Turn on ${Name}`} loading={busy} onPress={() => void turnOn()} />
          <View style={{ height: space.md }} />
          <Button variant="quiet" label="Not now" onPress={notNow} />
        </View>
      </View>
    </Screen>
  );
}

const st = {
  badge: {
    width: 76,
    height: 76,
    borderWidth: 1.5,
    borderColor: colors.accent,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  note: {
    flexDirection: "row" as const,
    gap: space.sm,
    alignItems: "flex-start" as const,
    backgroundColor: colors.wash,
    padding: space.md,
    marginTop: space.lg,
  },
};
