/**
 * A row you can act on without opening it.
 *
 * Measured before this existed: no swipe action anywhere in the app, and
 * four long-press handlers in eighty files. Starting a timer was open →
 * Start → back — four taps to begin ten minutes of work, repeated every
 * time you switch task. The two things people do dozens of times a day
 * were the two buried deepest.
 *
 * Rules this holds to:
 *
 * - Nothing lives *only* behind a gesture. Every action here also exists
 *   inside the task; this is the shortcut, not the door.
 * - Nothing destructive. Start and Done, which the flash bar can take back.
 *   Reassign needs a person and delete cannot be undone, so both stay in
 *   the hold-menu and the task screen.
 * - It must not fight the list. activeOffsetX makes the pan wait for real
 *   horizontal travel, and failOffsetY hands the gesture straight back to
 *   the scroll the moment the finger goes down the screen — which is what
 *   lets this sit inside the SectionList rather than needing its own.
 *
 * The actions sit *under* the row and are revealed by translating the row
 * itself, so there is no second copy of the row to keep in step.
 */
import { useCallback } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { colors, hairline, type as t } from "../theme";

export type SwipeAction = {
  label: string;
  /** The button's ground. Oxblood starts, green finishes. */
  color: string;
  /** Text on that ground. */
  ink: string;
  onPress: () => void;
};

const WIDTH = 84;

export function SwipeRow({ actions, children }: { actions: SwipeAction[]; children: React.ReactNode }) {
  const open = WIDTH * actions.length;
  const x = useSharedValue(0);
  const start = useSharedValue(0);

  /* .set()/.get() rather than .value: the React Compiler's immutability rule
     reads a `.value =` on a hook's return as mutating a hook argument, and
     Reanimated added these accessors for exactly that. */
  const close = useCallback(() => {
    x.set(withTiming(0, { duration: 160 }));
  }, [x]);

  const buzz = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const pan = Gesture.Pan()
    /* Wait for 14px sideways before claiming the touch, and give up entirely
       once the finger has travelled 10px vertically. Without the second rule
       a swipe that starts slightly diagonal steals the scroll. */
    .activeOffsetX([-14, 14])
    .failOffsetY([-10, 10])
    .onStart(() => {
      start.set(x.get());
    })
    .onUpdate((e) => {
      // Left only, and never further than the actions are wide.
      x.set(Math.min(0, Math.max(-open, start.get() + e.translationX)));
    })
    .onEnd((e) => {
      const past = x.get() < -open / 2 || e.velocityX < -500;
      const from = start.get();
      x.set(withSpring(past ? -open : 0, { damping: 20, stiffness: 240 }));
      if (past && from === 0) runOnJS(buzz)();
    });

  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <View style={s.wrap}>
      <View style={s.actions} pointerEvents="box-none">
        {actions.map((a) => (
          <Pressable
            key={a.label}
            style={[s.action, { backgroundColor: a.color }]}
            onPress={() => {
              close();
              a.onPress();
            }}
            accessibilityRole="button"
            accessibilityLabel={a.label}
          >
            <Text style={[t.label, { color: a.ink }]}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[s.face, slide]}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: colors.bg },
  actions: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, flexDirection: "row", justifyContent: "flex-end" },
  action: { width: WIDTH, alignItems: "center", justifyContent: "center" },
  face: { backgroundColor: colors.surface, borderTopWidth: hairline, borderTopColor: colors.line },
});
