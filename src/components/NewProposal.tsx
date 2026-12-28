import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Button } from "./ui";
import { Chip, chipRow, Sheet, sheetInput } from "./Sheet";
import { errorText, type Proposal } from "../lib/api";
import { useFlash } from "../lib/flash";
import { MAX_PAPER_BYTES, useCreateProposal, type NewProposalBody } from "../lib/proposals";
import { fileSize, pickDocument, type Picked } from "../lib/attach";
import { Icon } from "./Icon";
import { colors, fonts, hairline, radius, space, type as t } from "../theme";

/* Workflow 14, steps 2 and 3 — raising a proposal.
 *
 * Three steps, matching the three questions a founder will ask of it: what
 * the work is, who is doing it, and where the money would go. The board drew
 * two; the API needs a third required field in each of the first two
 * (expectedRoi and proposerPosition) that the board never mentions, and
 * putting those in with the bank details would have made one long form of
 * eighteen fields.
 *
 * Every rule below is the server's, checked here only so the button can
 * explain itself rather than the server doing it in red afterwards. */

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED"];

export function NewProposal({
  visible,
  onClose,
  onCreated,
  /** False when this person's designation is not on the server's list. */
  canCreate,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated: (p: Proposal) => void;
  canCreate: boolean;
}) {
  const create = useCreateProposal();
  const say = useFlash();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      locked={create.isPending}
      title="Raise a proposal"
      subtitle="Work you want funded, and the figure you want for it"
    >
      {visible ? (
        <Body
          canCreate={canCreate}
          busy={create.isPending}
          error={create.isError ? errorText(create.error) : null}
          onCancel={onClose}
          onCreate={(body) =>
            create.mutate(body, {
              onSuccess: (r) => {
                /* A raised proposal cannot be unraised — it is already in
                   someone's queue — so the bar offers the useful thing
                   instead: the proposal itself. */
                say("Proposal raised — it is with the approvers now", {
                  action: { label: "Open", onPress: () => router.push({ pathname: "/proposal/[id]", params: { id: r.proposal.id } }) },
                });
                onCreated(r.proposal);
                onClose();
              },
            })
          }
        />
      ) : null}
    </Sheet>
  );
}

function Body({
  canCreate,
  busy,
  error,
  onCreate,
  onCancel,
}: {
  canCreate: boolean;
  busy: boolean;
  error: string | null;
  onCreate: (b: NewProposalBody) => void;
  onCancel: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  const [title, setTitle] = useState("");
  const [projectName, setProjectName] = useState("");
  const [relatedWork, setRelatedWork] = useState("");
  const [budget, setBudget] = useState("");
  const [currency, setCurrency] = useState("INR");

  const [expectedRoi, setExpectedRoi] = useState("");
  const [proposerPosition, setProposerPosition] = useState("");
  const [isFreelancer, setFreelancer] = useState(false);
  const [timeline, setTimeline] = useState("");
  const [deliverables, setDeliverables] = useState("");

  const [holder, setHolder] = useState("");
  const [bankName, setBankName] = useState("");
  const [account, setAccount] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [upi, setUpi] = useState("");
  const [pan, setPan] = useState("");

  /* The papers. Each is the file or nothing; `paperError` is the one
     sentence a failed pick leaves behind, and it is cleared by the next
     attempt rather than by a timer. */
  const [cv, setCv] = useState<Picked | null>(null);
  const [slip, setSlip] = useState<Picked | null>(null);
  const [portfolio, setPortfolio] = useState("");
  const [paperError, setPaperError] = useState<string | null>(null);
  const [picking, setPicking] = useState<"cv" | "slip" | null>(null);

  const attach = (which: "cv" | "slip") => {
    setPaperError(null);
    setPicking(which);
    void pickDocument()
      .then((got) => {
        if (got === null) return;
        if (typeof got === "string") {
          setPaperError(got);
          return;
        }
        /* The server's limit is on the base64, not on the file, so the
           check has to be made against the inflated length — a 5.5 MB PDF
           is rejected by a 400 that says nothing useful otherwise. */
        if (got.data.length > 7_000_000 || got.size > MAX_PAPER_BYTES) {
          setPaperError(`"${got.name}" is larger than 5 MB.`);
          return;
        }
        (which === "cv" ? setCv : setSlip)(got);
      })
      .finally(() => setPicking(null));
  };

  const amount = Number(budget.replace(/[^\d.]/g, ""));

  const step1 =
    title.trim().length >= 3 &&
    projectName.trim().length >= 2 &&
    relatedWork.trim().length >= 10 &&
    amount > 0;
  const step2 = expectedRoi.trim().length >= 2 && proposerPosition.trim().length >= 2;
  /* Step 3 asks for nothing. All three papers are optional on the server
     and a proposal without them is a real proposal, so the gate is open —
     the step exists to offer them, not to demand them. */
  const step4 =
    holder.trim().length >= 2 &&
    bankName.trim().length >= 2 &&
    account.trim().length >= 4 &&
    ifsc.trim().length >= 4;

  if (step === 1) {
    return (
      <ScrollView style={st.scroll} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        <Text style={[t.small, { marginBottom: space.sm }]}>Step 1 of 4 · the work</Text>

        <Text style={[t.label, { marginBottom: 6 }]}>Title</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Reporting module build"
          placeholderTextColor={colors.dim}
          editable={!busy}
          style={sheetInput}
        />

        <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Project</Text>
        <TextInput
          value={projectName}
          onChangeText={setProjectName}
          placeholder="Which project it belongs to"
          placeholderTextColor={colors.dim}
          editable={!busy}
          style={st.line}
        />

        <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>The work itself</Text>
        <TextInput
          value={relatedWork}
          onChangeText={setRelatedWork}
          placeholder="What you would build, and what it touches"
          placeholderTextColor={colors.dim}
          multiline
          editable={!busy}
          style={[st.line, { minHeight: 84, textAlignVertical: "top" }]}
        />
        <Text style={[t.small, { marginTop: 6 }]}>
          This is what the founder reads first. A sentence or two at least — the server asks for ten
          characters, a reader asks for more.
        </Text>

        <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Budget</Text>
        <TextInput
          value={budget}
          onChangeText={setBudget}
          placeholder="740000"
          placeholderTextColor={colors.dim}
          keyboardType="number-pad"
          editable={!busy}
          style={[st.line, { fontVariant: ["tabular-nums"] }]}
        />
        <View style={[chipRow, { marginTop: space.sm }]}>
          {CURRENCIES.map((c) => (
            <Chip key={c} label={c} small on={currency === c} onPress={() => setCurrency(c)} />
          ))}
        </View>
        <Text style={[t.small, { marginTop: 6 }]}>
          The asking price. It is the opening figure, not the final one — the founder can counter.
        </Text>

        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Button label="Next" disabled={!step1} onPress={() => setStep(2)} />
          <Button variant="quiet" label="Cancel" onPress={onCancel} />
        </View>
      </ScrollView>
    );
  }

  if (step === 2) {
    return (
      <ScrollView style={st.scroll} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        <Text style={[t.small, { marginBottom: space.sm }]}>Step 2 of 4 · you, and the case for it</Text>

        <Text style={[t.label, { marginBottom: 6 }]}>Why it is worth it</Text>
        <TextInput
          value={expectedRoi}
          onChangeText={setExpectedRoi}
          placeholder="Cuts the monthly close from five days to one"
          placeholderTextColor={colors.dim}
          multiline
          editable={!busy}
          /* The bordered box, not sheetInput: that one is a single ruled line
             set in display type, which looks like a heading once it wraps. */
          style={[st.line, { minHeight: 64, textAlignVertical: "top" }]}
        />
        <Text style={[t.small, { marginTop: 6 }]}>Required. It is the line a founder decides on.</Text>

        <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Your position on it</Text>
        <TextInput
          value={proposerPosition}
          onChangeText={setProposerPosition}
          placeholder="Delivery lead"
          placeholderTextColor={colors.dim}
          editable={!busy}
          style={st.line}
        />

        {/* Not a nicety. The server only accepts a proposal from a CTO, CEO,
            Minister, head, freelancer or leadership role — unless this is
            ticked, which waives that check outright. Someone whose
            designation is not on that list needs it, and deserves to be told
            why rather than meeting a 403. */}
        <Pressable
          onPress={() => setFreelancer((v) => !v)}
          disabled={busy}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isFreelancer }}
          style={[st.check, isFreelancer ? st.checkOn : null]}
        >
          <View style={[st.box, isFreelancer ? st.boxOn : null]}>
            {isFreelancer ? <Text style={st.tick}>✓</Text> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[t.body, isFreelancer ? { fontFamily: fonts.bodySemi } : null]}>
              I am raising this as a freelancer
            </Text>
            <Text style={t.small}>
              {canCreate
                ? "Tick it only if it is true — it is recorded on the proposal and the accounts team checks it."
                : "Your designation is not one the server accepts proposals from. Ticking this is the one way it will take yours, so tick it only if it is true."}
            </Text>
          </View>
        </Pressable>

        <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Timeline (optional)</Text>
        <TextInput
          value={timeline}
          onChangeText={setTimeline}
          placeholder="Six weeks"
          placeholderTextColor={colors.dim}
          editable={!busy}
          style={st.line}
        />

        <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Deliverables (optional)</Text>
        <TextInput
          value={deliverables}
          onChangeText={setDeliverables}
          placeholder="Export pipeline, three dashboards, handover doc"
          placeholderTextColor={colors.dim}
          multiline
          editable={!busy}
          style={[st.line, { minHeight: 64, textAlignVertical: "top" }]}
        />

        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Button label="Next" disabled={!step2} onPress={() => setStep(3)} />
          <Button variant="quiet" label="Back" onPress={() => setStep(1)} />
        </View>
      </ScrollView>
    );
  }

  if (step === 3) {
    return (
      <ScrollView style={st.scroll} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        <Text style={[t.small, { marginBottom: space.sm }]}>Step 3 of 4 · your papers</Text>

        <Text style={[t.body, { marginBottom: space.lg }]}>
          All three are optional. Whoever reviews this can open everything you attach, and the person who
          verifies the bank details reads the name on the CV against the name on the account — so a CV is
          worth attaching even when nobody has asked for one.
        </Text>

        <Paper
          label="CV"
          hint="A PDF, up to 5 MB"
          file={cv}
          busy={picking === "cv"}
          disabled={busy}
          onPick={() => attach("cv")}
          onClear={() => setCv(null)}
        />
        <Paper
          label="Salary slip"
          hint="Optional — shows what you earn now"
          file={slip}
          busy={picking === "slip"}
          disabled={busy}
          onPick={() => attach("slip")}
          onClear={() => setSlip(null)}
        />

        {paperError ? (
          <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{paperError}</Text>
        ) : null}

        <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Portfolio</Text>
        <TextInput
          value={portfolio}
          onChangeText={setPortfolio}
          placeholder="github.com/you"
          placeholderTextColor={colors.dim}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          editable={!busy}
          style={sheetInput}
        />
        <Text style={[t.small, { marginTop: 6 }]}>A link, if you have one. It is stored as you type it.</Text>

        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Button label="Next" onPress={() => setStep(4)} />
          <Button variant="quiet" label="Back" onPress={() => setStep(2)} />
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={st.scroll} nestedScrollEnabled keyboardShouldPersistTaps="handled">
      <Text style={[t.small, { marginBottom: space.sm }]}>Step 4 of 4 · where it would be paid</Text>

      {/* The honest version of the board's "masked everywhere after you save
          it". It is not masked on the server; this app declines to draw it,
          which is a different promise and a smaller one. */}
      <Text style={[t.body, { marginBottom: space.lg }]}>
        Nothing is paid out of this form. It goes to the accounts team, who check it against the name on
        the proposal before any wallet is credited. Anyone who can open the proposal can read these
        details, so this app shows only the last four digits afterwards.
      </Text>

      <Text style={[t.label, { marginBottom: 6 }]}>Account holder</Text>
      <TextInput
        value={holder}
        onChangeText={setHolder}
        placeholder="As printed on the account"
        placeholderTextColor={colors.dim}
        editable={!busy}
        style={sheetInput}
      />

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Bank</Text>
      <TextInput
        value={bankName}
        onChangeText={setBankName}
        placeholder="HDFC Bank"
        placeholderTextColor={colors.dim}
        editable={!busy}
        style={st.line}
      />

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Account number</Text>
      <TextInput
        value={account}
        onChangeText={(v) => setAccount(v.replace(/\s/g, ""))}
        placeholder="12345678904417"
        placeholderTextColor={colors.dim}
        keyboardType="number-pad"
        autoCorrect={false}
        editable={!busy}
        style={[st.line, { fontFamily: fonts.mono }]}
      />

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>IFSC / SWIFT</Text>
      <TextInput
        value={ifsc}
        onChangeText={(v) => setIfsc(v.toUpperCase().replace(/\s/g, ""))}
        placeholder="HDFC0001234"
        placeholderTextColor={colors.dim}
        autoCapitalize="characters"
        autoCorrect={false}
        editable={!busy}
        style={[st.line, { fontFamily: fonts.mono }]}
      />

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>UPI ID (optional)</Text>
      <TextInput
        value={upi}
        onChangeText={setUpi}
        placeholder="name@bank"
        placeholderTextColor={colors.dim}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!busy}
        style={st.line}
      />

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>PAN / tax ID (optional)</Text>
      <TextInput
        value={pan}
        onChangeText={(v) => setPan(v.toUpperCase().replace(/\s/g, ""))}
        placeholder="ABCDE1234F"
        placeholderTextColor={colors.dim}
        autoCapitalize="characters"
        autoCorrect={false}
        editable={!busy}
        style={[st.line, { fontFamily: fonts.mono }]}
      />

      {error ? <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text> : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label="Send it"
          disabled={!step4}
          loading={busy}
          onPress={() =>
            onCreate({
              title: title.trim(),
              projectName: projectName.trim(),
              relatedWork: relatedWork.trim(),
              budget: amount,
              currency,
              expectedRoi: expectedRoi.trim(),
              proposerPosition: proposerPosition.trim(),
              isFreelancer,
              bankAccountHolder: holder.trim(),
              bankName: bankName.trim(),
              bankAccountNumber: account.trim(),
              bankIfscOrSwift: ifsc.trim(),
              ...(timeline.trim() ? { timeline: timeline.trim() } : {}),
              ...(deliverables.trim() ? { deliverables: deliverables.trim() } : {}),
              ...(upi.trim() ? { upiId: upi.trim() } : {}),
              ...(pan.trim() ? { panOrTaxId: pan.trim() } : {}),
              /* Name and bytes together or not at all: hasCv is true the
                 moment either lands, and a flag with nothing behind it
                 gives the reviewer a row that opens onto nothing. */
              ...(cv ? { cvFileName: cv.name, cvData: cv.data } : {}),
              ...(slip ? { salarySlipFileName: slip.name, salarySlipData: slip.data } : {}),
              ...(portfolio.trim() ? { portfolioUrl: portfolio.trim() } : {}),
            })
          }
        />
        <Button variant="quiet" label="Back" onPress={() => setStep(3)} />
      </View>
    </ScrollView>
  );
}

/* One attachable paper: a dashed slot while it is empty, a solid card with
 * the file's name and size once it is not. Tapping the card's cross takes it
 * off again — there is no "replace", because picking a second file from the
 * empty slot is the same gesture with one fewer step. */
function Paper({
  label,
  hint,
  file,
  busy,
  disabled,
  onPick,
  onClear,
}: {
  label: string;
  hint: string;
  file: Picked | null;
  busy: boolean;
  disabled: boolean;
  onPick: () => void;
  onClear: () => void;
}) {
  return (
    <Pressable
      onPress={file ? onClear : onPick}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={file ? `Remove ${label}, ${file.name}` : `Attach a ${label.toLowerCase()}`}
      style={[st.paper, file ? st.paperOn : null]}
    >
      <Icon name={file ? "file" : "plus"} size={17} color={file ? colors.accent : colors.dim} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={t.body} numberOfLines={1}>
          {label}
        </Text>
        <Text style={t.small} numberOfLines={1}>
          {busy ? "Choosing…" : file ? `${file.name} · ${fileSize(file.size)}` : hint}
        </Text>
      </View>
      {file ? <Icon name="cross" size={15} color={colors.dim} /> : null}
    </Pressable>
  );
}

const st = {
  paper: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.sm,
    padding: space.md,
    marginTop: space.sm,
    borderRadius: radius.card,
    borderWidth: hairline,
    borderStyle: "dashed" as const,
    borderColor: colors.line,
  },
  paperOn: { borderStyle: "solid" as const, backgroundColor: colors.surface },
  /* The sheet is tall enough for a short form; this one is not short. */
  scroll: { maxHeight: 460 },
  line: {
    borderWidth: hairline,
    borderColor: colors.line,
    padding: space.md,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
  },
  check: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.md,
    marginTop: space.lg,
    padding: space.md,
    borderWidth: hairline,
    borderColor: colors.line,
  },
  checkOn: { borderColor: colors.accent, backgroundColor: colors.wash },
  box: {
    width: 20,
    height: 20,
    marginTop: 2,
    borderWidth: hairline,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  tick: { fontFamily: fonts.body, fontSize: 13, lineHeight: 16, color: colors.accentInk },
} as const;
