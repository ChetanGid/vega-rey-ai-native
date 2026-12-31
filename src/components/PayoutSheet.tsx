import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { Button, Field } from "./ui";
import { Chip, Sheet, chipRow } from "./Sheet";
import { api, errorText, type FreelancerWallet, type OtpChannel, type PayoutDetails } from "../lib/api";
import { useAuth } from "../lib/auth";
import { colors, fonts, hairline, radius, space, type as t } from "../theme";

/* Where payouts go.
 *
 * Two steps, and the split is the server's: the first call saves nothing, it
 * only sends a code and puts the details aside against an otpId. The second
 * carries the code alone — no account number travels twice. So a wrong code
 * loses the attempt rather than half-saving it, which is why Back returns to
 * the form with everything still typed in.
 *
 * Changing these pauses withdrawals for a day. That is the server's rule and
 * it is said here before anyone saves, not after.
 */
export function PayoutSheet({
  wallet,
  visible,
  onClose,
  onSaved,
}: {
  wallet: FreelancerWallet;
  visible: boolean;
  onClose: () => void;
  onSaved: (w: FreelancerWallet) => void;
}) {
  const { freelancer } = useAuth();
  const [step, setStep] = useState<"details" | "verify">("details");
  const [method, setMethod] = useState<"BANK" | "UPI">(wallet.payout?.method === "UPI" ? "UPI" : "BANK");
  const [name, setName] = useState(wallet.payout?.name ?? "");
  const [account, setAccount] = useState("");
  const [ifsc, setIfsc] = useState(wallet.payout?.ifsc ?? "");
  const [upi, setUpi] = useState("");
  const [channel, setChannel] = useState<OtpChannel>(freelancer?.email ? "EMAIL" : "SMS");
  const [sent, setSent] = useState<{ otpId: string; sentTo: string | null; devCode?: string } | null>(null);
  const [code, setCode] = useState("");
  const [trouble, setTrouble] = useState<string | null>(null);

  const noPhone = !freelancer?.phone;

  const details = (): PayoutDetails =>
    method === "BANK"
      ? { method, name: name.trim(), accountNumber: account.replace(/\s+/g, ""), ifsc: ifsc.trim().toUpperCase() }
      : { method, name: name.trim(), upi: upi.trim() };

  /** Everything the server checks, checked here first so nobody waits on a
   *  round trip to be told an IFSC is eleven characters. */
  function wrongDetails(): string | null {
    if (name.trim().length < 2) return "Enter the account holder's name.";
    if (method === "BANK") {
      if (!/^\d{9,18}$/.test(account.replace(/\s+/g, ""))) return "Enter the bank account number (9 to 18 digits).";
      if (!/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(ifsc.trim())) return "Enter a valid IFSC code, like HDFC0001234.";
    } else if (!/^[\w.-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,64}$/.test(upi.trim())) {
      return "Enter a valid UPI ID, like name@bank.";
    }
    return null;
  }

  const ask = useMutation({
    mutationFn: () => api.freelancerPayoutCode({ ...details(), channel }),
    onSuccess: (r) => {
      setSent(r);
      setCode("");
      setTrouble(null);
    },
    onError: (e) => setTrouble(errorText(e, "That code could not be sent.")),
  });

  const save = useMutation({
    mutationFn: () => api.freelancerSetPayout(sent!.otpId, code),
    onSuccess: (r) => {
      onSaved(r.wallet);
      reset();
    },
    onError: (e) => {
      setTrouble(errorText(e, "That code did not work."));
      setCode("");
    },
  });

  const reset = () => {
    setStep("details");
    setSent(null);
    setCode("");
    setTrouble(null);
    setAccount("");
    setUpi("");
  };

  const busy = ask.isPending || save.isPending;
  /* What is about to be saved, said back in the person's own terms. The last
     four digits only — the same as the server will ever show them again. */
  const saying =
    method === "BANK"
      ? `${name.trim()} · account ending ${account.replace(/\s+/g, "").slice(-4)} · ${ifsc.trim().toUpperCase()}`
      : `${name.trim()} · ${upi.trim().toLowerCase()}`;

  return (
    <Sheet
      visible={visible}
      onClose={busy ? () => undefined : () => (onClose(), reset())}
      locked={busy}
      title="Where payouts go"
      subtitle={
        step === "verify"
          ? "Step 2 of 2: confirm with a code sent to your email or mobile."
          : "Step 1 of 2: your account details. A withdrawal already waiting keeps the details it was asked for with."
      }
    >
      {step === "details" ? (
        <>
          <Text style={t.label}>HOW TO PAY YOU</Text>
          <View style={[chipRow, { marginTop: space.sm, marginBottom: space.lg }]}>
            <Chip label="Bank account" on={method === "BANK"} onPress={() => setMethod("BANK")} small />
            <Chip label="UPI" on={method === "UPI"} onPress={() => setMethod("UPI")} small />
          </View>

          <Field
            label="ACCOUNT HOLDER'S NAME"
            value={name}
            onChangeText={setName}
            maxLength={120}
            autoCapitalize="words"
            placeholder="As the bank has it"
          />

          {method === "BANK" ? (
            <>
              <Field
                label="ACCOUNT NUMBER"
                value={account}
                onChangeText={setAccount}
                keyboardType="number-pad"
                maxLength={30}
                placeholder="9 to 18 digits"
              />
              <Field
                label="IFSC"
                value={ifsc}
                onChangeText={(v) => setIfsc(v.toUpperCase())}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={11}
                placeholder="HDFC0001234"
              />
            </>
          ) : (
            <Field
              label="UPI ID"
              value={upi}
              onChangeText={setUpi}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={120}
              placeholder="name@bank"
            />
          )}

          {trouble ? <Trouble say={trouble} /> : null}

          <Button
            label="Save and continue"
            onPress={() => {
              const bad = wrongDetails();
              if (bad) return setTrouble(bad);
              setTrouble(null);
              setStep("verify");
            }}
          />
          <View style={{ height: space.sm }} />
          <Button variant="quiet" label="Cancel" onPress={() => (onClose(), reset())} />
        </>
      ) : (
        <>
          <View style={s.saying}>
            <Text style={t.small}>Saving</Text>
            <Text style={[t.body, { marginTop: 1 }]}>{saying}</Text>
            <View style={{ marginTop: space.xs }}>
              <Button
                variant="quiet"
                label="Edit"
                disabled={busy}
                onPress={() => {
                  setStep("details");
                  setSent(null);
                  setCode("");
                  setTrouble(null);
                }}
              />
            </View>
          </View>

          {sent ? (
            <>
              <Text style={[t.small, { marginTop: space.md }]}>
                {sent.sentTo
                  ? `We sent a 6-digit code to ${sent.sentTo}. It works for 10 minutes.`
                  : "If an account matches, we sent it a 6-digit code. It works for 10 minutes."}
              </Text>

              {/* Only on a deployment with no mail or SMS wired up. It is the
                  code itself, so it is shown and never written anywhere. */}
              {sent.devCode ? (
                <View style={s.dev}>
                  <Text style={t.small}>Email and SMS are not set up yet. Your code is</Text>
                  <Text style={s.devCode}>{sent.devCode}</Text>
                </View>
              ) : null}

              <Field
                label="6-DIGIT CODE"
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoFocus
                maxLength={6}
                style={{ fontFamily: fonts.mono, fontSize: 20, letterSpacing: 6, textAlign: "center" }}
              />

              {trouble ? <Trouble say={trouble} /> : null}

              <Button
                label="Verify and save"
                loading={save.isPending}
                disabled={code.length !== 6 || busy}
                onPress={() => save.mutate()}
              />
              <View style={{ height: space.sm }} />
              <Button
                variant="quiet"
                label="Send a new code"
                disabled={busy}
                onPress={() => ask.mutate()}
              />
              <View style={{ height: space.sm }} />
              <Button
                variant="quiet"
                label={`Send it to my ${channel === "EMAIL" ? "mobile" : "email"} instead`}
                disabled={busy || (channel === "EMAIL" && noPhone)}
                onPress={() => {
                  setChannel(channel === "EMAIL" ? "SMS" : "EMAIL");
                  setSent(null);
                  setCode("");
                  setTrouble(null);
                }}
              />
            </>
          ) : (
            <>
              <Text style={[t.label, { marginTop: space.md }]}>SEND THE CODE TO</Text>
              <View style={[chipRow, { marginTop: space.sm }]}>
                <Chip label="Email" on={channel === "EMAIL"} onPress={() => setChannel("EMAIL")} small />
                <Chip
                  label="Mobile (SMS)"
                  on={channel === "SMS"}
                  onPress={() => (noPhone ? undefined : setChannel("SMS"))}
                  small
                />
              </View>
              {noPhone ? (
                <Text style={[t.small, { marginTop: space.xs }]}>
                  No mobile number on your account yet: add it on your profile to use SMS.
                </Text>
              ) : null}
              <Text style={[t.small, { marginTop: space.sm }]}>
                We send a 6-digit code there. Entering it saves the details.
              </Text>

              {trouble ? <Trouble say={trouble} /> : null}

              <View style={{ marginTop: space.lg, gap: space.sm }}>
                <Button label="Send code" loading={ask.isPending} disabled={busy} onPress={() => ask.mutate()} />
                <Button variant="quiet" label="Back" disabled={busy} onPress={() => setStep("details")} />
              </View>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

function Trouble({ say }: { say: string }) {
  return (
    <View style={s.trouble}>
      <Text style={t.small}>{say}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  saying: {
    padding: space.md,
    backgroundColor: colors.wash,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
  },
  dev: {
    marginTop: space.sm,
    padding: space.md,
    backgroundColor: colors.surface,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
  },
  devCode: {
    fontFamily: fonts.mono,
    fontSize: 18,
    letterSpacing: 4,
    color: colors.ink,
    marginTop: 2,
  },
  trouble: {
    marginBottom: space.md,
    padding: space.sm,
    backgroundColor: colors.warnWash,
    borderWidth: hairline,
    borderColor: colors.warn,
    borderRadius: radius.button,
  },
});
