import { useState } from "react";
import { ScrollView, Switch, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Empty, LargeTitle, Pill, Row, Screen, Section } from "../../src/components/ui";
import { Chip, chipRow } from "../../src/components/Sheet";
import { useAuth, useRoles } from "../../src/lib/auth";
import { useNotifications } from "../../src/lib/notifications";
import { useQuestions } from "../../src/lib/questions";
import { useRouted } from "../../src/lib/routed";
import { canManageOrg } from "../../src/lib/org";
import { api } from "../../src/lib/api";
import { keys } from "../../src/lib/query";
import { API_BASE, API_SOURCE } from "../../src/lib/config";
import { resetNotificationPrompt } from "../../src/lib/notify";
import { applyTheme, colors, fonts, hairline, savedTheme, space, type as t, type ThemeName } from "../../src/theme";

/** One place More can send you: what it is called, what it does, and how to get there. */
type Dest = { title: string; meta: string; go: () => void };

const THEMES: { key: ThemeName; label: string }[] = [
  { key: "light", label: "Paper" },
  { key: "dark", label: "Ink" },
  { key: "system", label: "Match the phone" },
];

export default function More() {
  const [picked, setPicked] = useState<ThemeName>(savedTheme());
  const [reopen, setReopen] = useState(false);
  const { me, signOut, biometricEnabled, setBiometricEnabled } = useAuth();
  const { canApprove, canSeeAgent, canSeeMonitoring, roles, pages } = useRoles();
  /* The bell's count. It is already cached for the inbox screen, so reading it
     here costs nothing extra. */
  const unread = useNotifications().data?.unreadCount ?? 0;
  /* The other half of workflow 1: what people asked *you*. */
  const waiting = useQuestions().waiting;
  const routed = useRouted();
  /* The waiting count for the Payouts badge. Only asked for when the row
     exists, so nobody else pays for a request that answers 403. */
  const payouts = useQuery({
    queryKey: keys.payouts("count"),
    queryFn: () => api.payoutCount(),
    enabled: !!pages?.payouts,
    staleTime: 60_000,
  });
  /* Bid budgets waiting on this person. Separate from the approvals badge
     above it: that one counts requests, this one counts money. */
  const budget = useQuery({
    queryKey: keys.budgetApprovals("count"),
    queryFn: () => api.budgetApprovalCount(),
    enabled: pages?.freelance !== false,
    staleTime: 60_000,
  });
  const [term, setTerm] = useState("");
  const match = term.trim().toLowerCase();

  /* Every place this screen can send you, in the order the sections list them.
     Built from the same me.pages flags the rows below are gated on, so the two
     can never disagree about what you are allowed to open. */
  const destinations: Dest[] = [
    { title: "Notifications", meta: "Everything the app has told you", go: () => router.push("/notifications") },
    { title: "Questions", meta: "What colleagues sent you with @", go: () => router.push("/questions") },
    { title: "Routed to you", meta: "Requests the Central Agent sent to your department", go: () => router.push("/routed") },
    { title: "Change password", meta: "You will need the one you use now", go: () => router.push("/(auth)/password") },
    { title: "Wallet", meta: "Your payout balance and ledger", go: () => router.push("/wallet") },
    ...(pages?.tokens
      ? [{ title: "Tokens", meta: "Department wallets Vega Rey spends when it answers", go: () => router.push("/tokens") }]
      : []),
    ...(pages?.projects !== false
      ? [{ title: "Projects", meta: "Work, teams and progress", go: () => router.push("/projects") }]
      : []),
    ...(pages?.chatProjects
      ? [{ title: "Chat projects", meta: "Chats grouped, with instructions they all follow", go: () => router.push("/chat-projects") }]
      : []),
    ...(pages?.proposals !== false
      ? [{ title: "Proposals", meta: "Budgets put forward for approval", go: () => router.push("/proposals") }]
      : []),
    ...(pages?.organization !== false
      ? [
          { title: "People", meta: "Everyone in the workspace", go: () => router.push("/people") },
          { title: "Industries", meta: "Companies, departments and the people in them", go: () => router.push("/org") },
          { title: "Companies", meta: "Every company, across the industries", go: () => router.push("/companies") },
        ]
      : []),
    ...(canManageOrg(me)
      ? [{ title: "Owners", meta: "The clients who own companies", go: () => router.push("/owners") }]
      : []),
    ...(pages?.freelancers
      ? [{ title: "Freelancers", meta: "People outside who bid for work", go: () => router.push("/freelancers") }]
      : []),
    ...(pages?.payouts
      ? [{ title: "Payouts", meta: "Money out to freelancers, and the receipts", go: () => router.push("/payouts") }]
      : []),
    ...(pages?.freelance !== false
      ? [
          { title: "Tickets", meta: "Work put out to freelancers, and who bid", go: () => router.push("/tickets") },
          { title: "Budget approvals", meta: "Picks above the agreed budget", go: () => router.push("/budget") },
        ]
      : []),
    ...(canApprove
      ? [{ title: "Approvals", meta: "Requests held for a minister to decide", go: () => router.push("/approvals") }]
      : []),
    ...(canSeeMonitoring
      ? [{ title: "Monitoring", meta: "Spend and engine activity", go: () => router.push("/monitoring") }]
      : []),
    ...(pages?.vegaControl
      ? [{ title: "Vega Control", meta: "Models, documents, eval cases and traces", go: () => router.push("/vega") }]
      : []),
    ...(canSeeAgent
      ? [{ title: "Central Agent", meta: "Every request, what it decided, and the engines", go: () => router.push("/agent") }]
      : []),
  ];

  const found = match
    ? destinations.filter(
        (d) => d.title.toLowerCase().includes(match) || d.meta.toLowerCase().includes(match),
      )
    : [];

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
        <LargeTitle title="More" />

        <Section>
          <View style={{ paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: colors.surface }}>
            <Text style={t.h2}>{me?.fullName ?? "—"}</Text>
            <Text style={[t.small, { marginTop: 2 }]}>
              {[me?.designation.name, me?.departments[0]?.name, me?.company.name].filter(Boolean).join(" · ") || "—"}
            </Text>
            {roles.length ? (
              <Text style={[t.label, { marginTop: space.sm }]}>
                {roles.map((r) => r.role).join(" · ")}
              </Text>
            ) : null}
            {/* The board draws a workspace picker here. There is nothing to
                pick: /me returns one `company` and no list, and the server has
                no notion of a second workspace or of switching between them. A
                chooser with one entry is a lie about what the product does, so
                the workspace is stated instead. */}
            <Text style={[t.small, { marginTop: space.sm }]}>
              Signed in to {me?.company.name ?? "your workspace"}.
            </Text>
          </View>
        </Section>

        {/* Search.

           More is not a settings screen — it is where two thirds of this app
           lives, in nine sections, on a phone. Everything was reachable and
           nothing was findable. The filter is local: the rows are a static
           list already gated on me.pages, so nothing is asked of the server
           and this works offline, which no other search in the app does.

           Role still decides what exists. The search narrows what a person
           can already see and can never surface a destination they cannot
           open. */}
        <View style={{ paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }}>
          <TextInput
            value={term}
            onChangeText={setTerm}
            placeholder="Search More…"
            placeholderTextColor={colors.dim}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
            style={search}
          />
        </View>

        {match ? (
          <Section label={`${found.length} of ${destinations.length}`}>
            {found.length === 0 ? (
              <Empty
                title="Nothing by that name"
                body="The search reads the name of a place and the line under it — half of these are better known by what they do."
              />
            ) : (
              found.map((d, i) => (
                <Row key={d.title} first={i === 0} title={d.title} meta={d.meta} onPress={d.go} />
              ))
            )}
          </Section>
        ) : (
          <>
          <Section label="Inbox">
            <Row
              first
              title="Notifications"
              meta="Everything the app has told you"
              onPress={() => router.push("/notifications")}
              right={unread > 0 ? <Pill label={`${unread} new`} tone="accent" /> : undefined}
            />
          </Section>

          <Section label="Asked of you">
            <Row
              first
              title="Questions"
              meta="What colleagues sent you with @"
              onPress={() => router.push("/questions")}
              right={waiting > 0 ? <Pill label={`${waiting} waiting`} tone="warn" /> : undefined}
            />
            <Row
              title="Routed to you"
              meta="Requests the Central Agent sent to your department"
              onPress={() => router.push("/routed")}
              right={routed.waiting > 0 ? <Pill label={`${routed.waiting} waiting`} tone="warn" /> : undefined}
            />
          </Section>

          {/* With more than five areas a five-slot tab bar stops working, so More
              becomes the menu — the same job the web sidebar does. Gating matches
              the web: me.pages is the server's permission map, and a page is shown
              unless it is explicitly switched off. */}
          <Section label="Workspace">
            <Row first title="Wallet" meta="Your payout balance and ledger" onPress={() => router.push("/wallet")} />
            {/* A different thing from the row above: token wallets belong to
                departments and are what Vega Rey spends when it answers.
                Gated on me.pages.tokens, as the web gates its Tokens page. */}
            {pages?.tokens ? (
              <Row
                /* "Tokens", the word the web sidebar uses. It read
                   "Department wallets" here, so anyone who learned the web
                   searched More for Tokens and found nothing. */
                title="Tokens"
                meta="Department wallets Vega Rey spends when it answers"
                onPress={() => router.push("/tokens")}
              />
            ) : null}
            {pages?.projects !== false ? (
              <Row title="Projects" meta="Work, teams and progress" onPress={() => router.push("/projects")} />
            ) : null}
            {pages?.chatProjects ? (
              <Row
                title="Chat projects"
                meta="Chats grouped, with instructions they all follow"
                onPress={() => router.push("/chat-projects")}
              />
            ) : null}
            {pages?.proposals !== false ? (
              <Row title="Proposals" meta="Budgets put forward for approval" onPress={() => router.push("/proposals")} />
            ) : null}
            {pages?.organization !== false ? (
              <>
                <Row title="People" meta="Everyone in the workspace" onPress={() => router.push("/people")} />
                {/* Reads are open to anyone with pages.organization; every write
                    inside is gated again on manageOrganization. */}
                <Row
                  /* "Industries" on the web; same page, same word. */
                  title="Industries"
                  meta="Companies, departments and the people in them"
                  onPress={() => router.push("/org")}
                />
                {/* Workflow 19. Measured: GET /org/companies answers everyone —
                    Priya, who holds no role, gets all three — so this row sits
                    with the other organisation reads. */}
                <Row
                  title="Companies"
                  meta="Every company, across the industries"
                  onPress={() => router.push("/companies")}
                />
              </>
            ) : null}
            {/* Owners is the exception. GET /org/owners answers anyone who is
                not the founder or a minister with an empty list rather than a
                refusal, so an ungated row would open a screen that is blank for
                a reason the screen cannot explain. */}
            {canManageOrg(me) ? (
              <Row
                title="Owners"
                meta="The clients who own companies"
                onPress={() => router.push("/owners")}
              />
            ) : null}
            {/* People outside the company: their own login, their own app, no
                department. me.pages.freelancers is the server's own answer to
                "may this person manage them" — every endpoint behind the row
                is a flat 403 without it, and an older server does not send the
                flag at all, which hides the row until the API is there. */}
            {pages?.freelancers ? (
              <Row
                title="Freelancers"
                meta="People outside who bid for work"
                onPress={() => router.push("/freelancers")}
              />
            ) : null}
            {/* Accounts and the Founder. A different wallet again from the two
                rows above: this one is what leaves the company. */}
            {pages?.payouts ? (
              <Row
                title="Payouts"
                meta="Money out to freelancers, and the receipts"
                onPress={() => router.push("/payouts")}
                right={payouts.data?.count ? <Pill label={`${payouts.data.count} waiting`} tone="warn" /> : undefined}
              />
            ) : null}
            {/* The work itself. Everyone on a team can own a ticket, so these
                two are not gated on leading anything — the server decides what
                each person's list holds. */}
            {pages?.freelance !== false ? (
              <>
                <Row
                  title="Tickets"
                  meta="Work put out to freelancers, and who bid"
                  onPress={() => router.push("/tickets")}
                />
                <Row
                  title="Budget approvals"
                  meta="Picks above the agreed budget"
                  onPress={() => router.push("/budget")}
                  right={budget.data?.count ? <Pill label={`${budget.data.count} waiting`} tone="warn" /> : undefined}
                />
              </>
            ) : null}
          </Section>

          {/* The approvals list had no route into it until now: the detail
              screen has been in the app since the first pass, reachable only
              from a notification link. Gated on me.pages.approvals, as the web
              sidebar is. */}
          {canApprove ? (
            <Section label="Approvals">
              <Row
                first
                title="Approvals"
                meta="Requests held for a minister to decide"
                onPress={() => router.push("/approvals")}
              />
            </Section>
          ) : null}

          {canSeeMonitoring || canSeeAgent || pages?.vegaControl ? (
            <Section label="Leaders">
              {canSeeMonitoring ? (
                <Row first title="Monitoring" meta="Spend and engine activity" onPress={() => router.push("/monitoring")} />
              ) : null}
              {/* Gated on me.pages.agent: GET /agent/requests 403s without it. */}
              {/* Leaders only, gated on me.pages.vegaControl — every /vega
                  endpoint 403s without it. */}
              {pages?.vegaControl ? (
                <Row
                  first={!canSeeMonitoring}
                  title="Vega Control"
                  meta="Models, documents, eval cases and traces"
                  onPress={() => router.push("/vega")}
                />
              ) : null}
              {canSeeAgent ? (
                <Row
                  title="Central Agent"
                  meta="Every request, what it decided, and the engines"
                  onPress={() => router.push("/agent")}
                />
              ) : null}
            </Section>
          ) : null}

          {/* Paper or ink.
            
              The chips restart the app rather than repainting it: the palette
              is read once at launch because the styles are built at import.
              That is said out loud under the chips rather than hidden, so a
              one-second reload is expected instead of alarming. */}
          <Section label="Appearance">
            <View style={[chipRow, { paddingHorizontal: space.lg, paddingVertical: space.md }]}>
              {THEMES.map((o) => (
                <Chip
                  key={o.key}
                  small
                  label={o.label}
                  on={picked === o.key}
                  onPress={() => {
                    if (o.key === picked) return;
                    setPicked(o.key);
                    void applyTheme(o.key).then((reloading) => {
                      if (!reloading) setReopen(true);
                    });
                  }}
                />
              ))}
            </View>
            <Text style={[t.small, { paddingHorizontal: space.lg, paddingBottom: space.md }]}>
              {reopen
                ? "Saved. Close and reopen Vega Rey to see it."
                : picked === "system"
                  ? "Follows the phone, read when the app opens. Switching takes a moment — the app reloads into it."
                  : "Switching takes a moment — the app reloads into it."}
            </Text>
          </Section>

          <Section label="Security">
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: space.lg,
                paddingVertical: space.md,
                backgroundColor: colors.surface,
                borderTopWidth: hairline,
                borderTopColor: colors.line,
              }}
            >
              <View style={{ flex: 1, paddingRight: space.md }}>
                <Text style={t.h3}>Require Face ID</Text>
                <Text style={[t.small, { marginTop: 2 }]}>Ask to unlock each time the app is opened.</Text>
              </View>
              <Switch
                value={biometricEnabled}
                onValueChange={setBiometricEnabled}
                trackColor={{ true: colors.accent, false: colors.line }}
              />
            </View>
            <Row
              title="Change password"
              meta="You will need the one you use now"
              onPress={() => router.push("/(auth)/password")}
            />
          </Section>

          <Section label="Account">
            <Row
              first
              title="What you use this for"
              meta="Shapes how answers are written"
              onPress={() => router.push("/welcome")}
            />
            <Row title="Sign out" onPress={() => void signOut()} />
          </Section>

          <Section label="Build">
            <View style={{ paddingHorizontal: space.lg }}>
              <Text style={t.mono}>{API_BASE}</Text>
              <Text style={[t.label, { marginTop: 2 }]}>from {API_SOURCE}</Text>
            </View>
            {__DEV__ ? (
              <View style={{ marginTop: space.md }}>
                <Row
                  first
                  title="Reset the notification prompt"
                  meta="Development only — lets the explainer appear again"
                  onPress={resetNotificationPrompt}
                />
              </View>
            ) : null}
          </Section>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const search = {
  borderWidth: hairline,
  borderColor: colors.line,
  backgroundColor: colors.surface,
  paddingHorizontal: space.md,
  paddingVertical: 10,
  fontFamily: fonts.body,
  fontSize: 15,
  color: colors.ink,
};
