/**
 * Hold a task row for the rest of what you can do to it.
 *
 * The swipe carries the two actions people repeat all day. This carries the
 * two that need a screen or a person, plus the door itself. Every item here
 * also exists inside the task — a hold is not discoverable, so it is never
 * the only way to reach anything.
 *
 * Written as a sheet rather than a native action sheet because the native
 * one differs between the two platforms in exactly the places this needs to
 * be legible: the sub-line under each action, and the task's own title at
 * the top so you can see which row you are holding.
 */
import { Text, View } from "react-native";
import { router } from "expo-router";
import { Button, Row } from "./ui";
import { Sheet } from "./Sheet";
import { space, type as t } from "../theme";
import type { Task } from "../lib/api";

export type TaskMenuTask = Pick<Task, "id" | "title"> & {
  project?: { name: string } | null;
  dueAt?: string | null;
};

export function TaskMenu({
  task,
  onClose,
  running,
  onStart,
  onDone,
  onReassign,
  subtitle,
}: {
  /** null closes it. Holding the task here keeps the title right while it animates out. */
  task: TaskMenuTask | null;
  onClose: () => void;
  running: boolean;
  onStart: () => void;
  onDone: () => void;
  /** Absent when this person cannot hand the task on. */
  onReassign?: () => void;
  subtitle?: string;
}) {
  const act = (f: () => void) => () => {
    onClose();
    f();
  };

  return (
    <Sheet visible={!!task} onClose={onClose} title={task?.title ?? ""} subtitle={subtitle}>
      <View>
        <Row
          first
          title={running ? "Stop the timer" : "Start the timer"}
          meta={running ? "Logs the time and leaves the task open" : "Runs until you stop it"}
          onPress={act(onStart)}
        />
        <Row title="Mark it done" meta="Tells whoever gave it to you" onPress={act(onDone)} />
        {onReassign ? (
          <Row
            title="Hand it to someone else"
            meta="Pick from the project's team, or let Vega Rey pick"
            onPress={act(onReassign)}
          />
        ) : null}
        <Row
          title="Open the task"
          meta="Everything, including the timer log"
          onPress={act(() => {
            if (task) router.push({ pathname: "/task/[id]", params: { id: task.id } });
          })}
        />
        <Text style={[t.small, { marginTop: space.md, textAlign: "center" }]}>
          Everything here is also inside the task.
        </Text>
        <View style={{ marginTop: space.md }}>
          <Button variant="quiet" label="Cancel" onPress={onClose} />
        </View>
      </View>
    </Sheet>
  );
}
