import { Tabs } from "expo-router";
import { Icon } from "../../../src/components/Icon";
import { UnderTabs } from "../../../src/components/ui";
import { colors, fonts, hairline } from "../../../src/theme";

/* The four tabs.
 *
 * Its own tab bar, not a tab inside the staff one, because it is its own
 * account: a freelancer has no `pages`, no colleagues, no company of their
 * own, and every staff screen 403s for them. Four tabs, the same four the
 * website's sidebar has, in the same order.
 *
 * Board and My bids need an approved freelancer — the server gates both
 * (freelance.routes.ts: `r.use(['/tickets', '/bids'], requireApprovedFreelancer)`).
 * They stay in the bar while approval is pending rather than appearing later:
 * a tab that materialises is harder to understand than one that explains
 * itself, and each says what it is waiting for. The wallet is never gated —
 * money already earned stays reachable even while an account is stopped. */
export default function FreelancerTabs() {
  // Signed-in checks live in the Stack above, so they also cover the screens
  // pushed over this bar.
  return (
    <UnderTabs.Provider value>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.dim,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopWidth: hairline,
            borderTopColor: colors.line,
            elevation: 0,
          },
          tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 11 },
        }}
      >
        <Tabs.Screen name="board" options={{ title: "Board", tabBarIcon: ({ color }) => <Icon name="board" color={color} /> }} />
        <Tabs.Screen name="bids" options={{ title: "My bids", tabBarIcon: ({ color }) => <Icon name="list" color={color} /> }} />
        <Tabs.Screen name="wallet" options={{ title: "Wallet", tabBarIcon: ({ color }) => <Icon name="wallet" color={color} /> }} />
        <Tabs.Screen name="account" options={{ title: "Profile", tabBarIcon: ({ color }) => <Icon name="person" color={color} /> }} />
      </Tabs>
    </UnderTabs.Provider>
  );
}
