import { Fragment } from "react";
import { Redirect, Tabs } from "expo-router";
import { Icon } from "../../src/components/Icon";
import { UnderTabs } from "../../src/components/ui";
import { NotificationPrompt } from "../../src/components/NotificationPrompt";
import { useAuth, useRoles } from "../../src/lib/auth";
import { colors, fonts, hairline } from "../../src/theme";

export default function TabsLayout() {
  const { status } = useAuth();
  const { canSeeTasks, canChat, canSeeRequests } = useRoles();

  /* Signed out, the tabs come down in this render — not in an effect.
   *
   * useRoles() reads `me`. The moment sign-out nulls it every permission
   * flips false, so this navigator rebuilds its route list with Tasks (and
   * anything else gated) gone. On a device that rebuild resets the focused
   * tab to the first one, which is how signing out from More left you looking
   * at a signed-out Home with an empty name — and a router.replace()
   * dispatched from an effect in the same commit is swallowed by it.
   *
   * Returning a redirect instead means the navigator never rebuilds with a
   * null user: it unmounts. Nothing races, because this happens while
   * rendering rather than after it.
   *
   * Only "signedOut" is handled. "loading" and "locked" are states these tabs
   * are never mounted during — app/index.tsx holds the screen for both — and
   * sending "locked" to sign-in would throw away a session that is still good. */
  if (status === "signedOut") return <Redirect href="/(auth)/sign-in" />;

  return (
    /* Everything below this point has the tab bar beneath it, and the tab
     * bar's height already includes the navigation-bar inset. Screens and
     * floating bars read this so they do not add it a second time. */
    <UnderTabs.Provider value>
    <Fragment>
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
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: ({ color }) => <Icon name="home" color={color} /> }} />
      <Tabs.Screen
        name="chat"
        options={{ title: "Chat", href: canChat ? undefined : null, tabBarIcon: ({ color }) => <Icon name="chat" color={color} /> }}
      />
      <Tabs.Screen
        name="requests"
        options={{
          title: "Requests",
          href: canSeeRequests ? undefined : null,
          tabBarIcon: ({ color }) => <Icon name="requests" color={color} />,
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: "Tasks",
          href: canSeeTasks ? undefined : null,
          tabBarIcon: ({ color }) => <Icon name="tasks" color={color} />,
        }}
      />
      <Tabs.Screen name="more" options={{ title: "More", tabBarIcon: ({ color }) => <Icon name="more" color={color} /> }} />
    </Tabs>
    {/* Silent until a request has been sent — see src/lib/notify.ts. */}
    <NotificationPrompt />
    </Fragment>
    </UnderTabs.Provider>
  );
}
