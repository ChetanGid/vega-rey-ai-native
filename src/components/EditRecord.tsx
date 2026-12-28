import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Button, Field } from "./ui";
import { Chip, chipRow, Sheet, sheetInput } from "./Sheet";
import { Icon } from "./Icon";
import { errorText, type EmployeeFullDetails } from "../lib/api";
import { useFlash } from "../lib/flash";
import { changed, toAmount, toDay, toInstant, useRecordActions, type RecordPatch } from "../lib/record";
import { colors, hairline, radius, space, type as t } from "../theme";

/* Workflow 20, screen 5 — nineteen fields, in three groups.
 *
 * One flat form of nineteen inputs on a phone is a form nobody finishes, so
 * it opens on the six that get filled in most — contact, joining, pay — and
 * keeps bank, tax and the rest behind a row each. Two taps to reach a field
 * nobody fills in is better than nineteen fields to scroll past to reach the
 * one they do.
 *
 * What goes to the server is only what moved. An empty PATCH is accepted
 * (measured: 200), but a save that changed nothing should not write an audit
 * line, so Save is dead until something has. */

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED"];

type Group = "main" | "bank" | "more";

export function EditRecord({
  visible,
  onClose,
  details,
  employeId,
}: {
  visible: boolean;
  onClose: () => void;
  details: EmployeeFullDetails;
  employeId: string;
}) {
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={details.employee.fullName}
      subtitle="Only leaders and they themselves see what you put here."
    >
      {visible ? <Body onClose={onClose} details={details} employeId={employeId} /> : null}
    </Sheet>
  );
}

function Body({
  onClose,
  details,
  employeId,
}: {
  onClose: () => void;
  details: EmployeeFullDetails;
  employeId: string;
}) {
  const say = useFlash();
  const save = useRecordActions(employeId);
  const [group, setGroup] = useState<Group>("main");

  const p = details.profile;
  const e = details.employee;

  const [email, setEmail] = useState(e.email ?? "");
  const [phone, setPhone] = useState(e.phone ?? "");
  const [joining, setJoining] = useState(toDay(p.joiningDate));
  const [salary, setSalary] = useState(p.salary != null ? String(p.salary) : "");
  const [currency, setCurrency] = useState(p.salaryCurrency ?? "INR");

  const [holder, setHolder] = useState(p.bankAccountHolder ?? "");
  const [bank, setBank] = useState(p.bankName ?? "");
  const [account, setAccount] = useState(p.bankAccountNumber ?? "");
  const [ifsc, setIfsc] = useState(p.bankIfscOrSwift ?? "");
  const [upi, setUpi] = useState(p.upiId ?? "");
  const [pan, setPan] = useState(p.panOrTaxId ?? "");

  const [address, setAddress] = useState(p.address ?? "");
  const [emergency, setEmergency] = useState(p.emergencyContact ?? "");
  const [notes, setNotes] = useState(p.notes ?? "");

  const empty = (v: string) => (v.trim() ? v.trim() : null);

  const before = {
    email: e.email ?? null,
    phone: e.phone ?? null,
    joiningDate: p.joiningDate ?? null,
    salary: p.salary ?? null,
    salaryCurrency: p.salaryCurrency ?? null,
    bankAccountHolder: p.bankAccountHolder ?? null,
    bankName: p.bankName ?? null,
    bankAccountNumber: p.bankAccountNumber ?? null,
    bankIfscOrSwift: p.bankIfscOrSwift ?? null,
    upiId: p.upiId ?? null,
    panOrTaxId: p.panOrTaxId ?? null,
    address: p.address ?? null,
    emergencyContact: p.emergencyContact ?? null,
    notes: p.notes ?? null,
  };

  const after = {
    email: empty(email),
    phone: empty(phone),
    joiningDate: toInstant(joining),
    salary: toAmount(salary),
    salaryCurrency: empty(currency),
    bankAccountHolder: empty(holder),
    bankName: empty(bank),
    bankAccountNumber: empty(account),
    bankIfscOrSwift: empty(ifsc),
    upiId: empty(upi),
    panOrTaxId: empty(pan),
    address: empty(address),
    emergencyContact: empty(emergency),
    notes: empty(notes),
  };

  const body: RecordPatch = changed(before, after);
  const moved = Object.keys(body).length;
  /* A day the server will not take. It answers "Invalid ISO datetime", which
     is true and unhelpful; this says the same thing in the shape it wants. */
  const badDay = joining.trim().length > 0 && !/^\d{4}-\d{2}-\d{2}$/.test(joining.trim());
  const badSalary = salary.trim().length > 0 && toAmount(salary) === null;

  return (
    <ScrollView style={{ maxHeight: 470 }} keyboardShouldPersistTaps="handled">
      <View style={[chipRow, { marginBottom: space.md }]}>
        <Chip label="Contact and pay" on={group === "main"} onPress={() => setGroup("main")} small />
        <Chip label="Bank, PAN and UPI" on={group === "bank"} onPress={() => setGroup("bank")} small />
        <Chip label="The rest" on={group === "more"} onPress={() => setGroup("more")} small />
      </View>

      {group === "main" ? (
        <>
          <Field
            label="Gmail / Email"
            value={email}
            onChangeText={setEmail}
            placeholder="name@company.com"
            keyboardType="email-address"
            autoCapitalize="none"
            style={sheetInput}
          />
          <Field
            label="Mobile number"
            value={phone}
            onChangeText={setPhone}
            placeholder="+91 …"
            keyboardType="phone-pad"
            style={sheetInput}
          />
          <Field
            label="Joined"
            value={joining}
            onChangeText={setJoining}
            placeholder="2024-04-01"
            autoCapitalize="none"
            style={sheetInput}
          />
          {badDay ? (
            <Text style={[t.small, { color: colors.accent, marginTop: -space.md, marginBottom: space.md }]}>
              Write the day as 2024-04-01.
            </Text>
          ) : null}

          <View style={{ flexDirection: "row", gap: space.sm }}>
            <View style={{ flex: 2 }}>
              <Field
                label="Salary a year"
                value={salary}
                onChangeText={setSalary}
                placeholder="1800000"
                keyboardType="number-pad"
                style={sheetInput}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[t.label, { marginBottom: 6 }]}>Currency</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={chipRow}>
                {CURRENCIES.map((c) => (
                  <Chip key={c} label={c} on={currency === c} onPress={() => setCurrency(c)} small />
                ))}
              </ScrollView>
            </View>
          </View>
          {badSalary ? (
            <Text style={[t.small, { color: colors.accent, marginBottom: space.md }]}>
              The salary has to be a number.
            </Text>
          ) : null}
        </>
      ) : null}

      {group === "bank" ? (
        <>
          <View style={s.warn}>
            <Icon name="lock" size={15} color={colors.accent} />
            <Text style={[t.small, { flex: 1, color: colors.ink }]}>
              Six fields nobody but a leader, or this person, ever sees.
            </Text>
          </View>
          <Field label="Account holder" value={holder} onChangeText={setHolder} style={sheetInput} />
          <Field label="Bank" value={bank} onChangeText={setBank} style={sheetInput} />
          <Field
            label="Account number"
            value={account}
            onChangeText={setAccount}
            autoCapitalize="none"
            style={sheetInput}
          />
          <Field
            label="IFSC or SWIFT"
            value={ifsc}
            onChangeText={setIfsc}
            autoCapitalize="characters"
            style={sheetInput}
          />
          <Field label="UPI" value={upi} onChangeText={setUpi} autoCapitalize="none" style={sheetInput} />
          <Field
            label="PAN or tax id"
            value={pan}
            onChangeText={setPan}
            autoCapitalize="characters"
            style={sheetInput}
          />
        </>
      ) : null}

      {group === "more" ? (
        <>
          <Field
            label="Address"
            value={address}
            onChangeText={setAddress}
            multiline
            style={[sheetInput, { minHeight: 70, textAlignVertical: "top" }]}
          />
          <Field
            label="Emergency contact"
            value={emergency}
            onChangeText={setEmergency}
            placeholder="Who to call, and on what number"
            style={sheetInput}
          />
          <Field
            label="Notes"
            value={notes}
            onChangeText={setNotes}
            multiline
            style={[sheetInput, { minHeight: 70, textAlignVertical: "top" }]}
          />
        </>
      ) : null}

      {save.isError ? (
        <Text style={[t.small, { color: colors.accent, marginBottom: space.sm }]}>{errorText(save.error)}</Text>
      ) : null}

      <Button
        label={
          badDay || badSalary
            ? "Fix the field above"
            : moved === 0
              ? "Nothing changed yet"
              : moved === 1
                ? "Save the one change"
                : `Save ${moved} changes`
        }
        icon="tick"
        disabled={moved === 0 || badDay || badSalary}
        loading={save.isPending}
        onPress={() =>
          save.mutate(body, {
            onSuccess: () => {
              /* The screen behind this is the record itself, so the change is
                 visible the moment it closes — the bar is here for the case
                 where it is not, a field in a group you had scrolled past. */
              say(moved === 1 ? "One change saved." : `${moved} changes saved.`);
              onClose();
            },
          })
        }
      />
      {/* Changes in a group you are not looking at still count. Without this
          "Save 3 changes" on a screen showing one field reads as a bug. */}
      {moved > 0 ? (
        <Text style={[t.small, { textAlign: "center", marginTop: 6 }]}>
          {Object.keys(body).length === 1 ? "One field" : `${moved} fields`}, across every group.
        </Text>
      ) : null}
      <View style={{ height: space.md }} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  warn: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    padding: space.sm,
    marginBottom: space.md,
    borderRadius: radius.card,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.wash,
  },
});
