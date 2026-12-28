import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import {
  Button,
  Empty,
  ErrorState,
  errorParts,
  LargeTitle,
  Skeleton,
  OfflineBar,
  Row,
  Screen,
} from "../../src/components/ui";
import { Chip, chipRow, Sheet } from "../../src/components/Sheet";
import { api, errorText, fmtTime, modelName, type Conversation } from "../../src/lib/api";
import { keys } from "../../src/lib/query";
import { useOnline } from "../../src/lib/useOnline";
import { colors, space, type as t } from "../../src/theme";

/* Screen 3 — Conversations.
 *
 * The chat itself is screen 4. This is only the way back into one, so it
 * stays a list of rules with the newest first and nothing else.
 *
 * Workflow 18 added the second list. Archiving is the only way a chat ever
 * leaves this screen — there is no delete — so the archive has to be reachable
 * from here or the chats in it are gone for good. The server keeps the two
 * apart (`?archived=true` returns one or the other, never both), so the phone
 * does too: a switch, not a filter over one list. */
export default function Chats() {
  const qc = useQueryClient();
  const online = useOnline();
  const [archived, setArchived] = useState(false);
  /** The chat whose sheet is open — long-press a row to get there. */
  const [acting, setActing] = useState<Conversation | null>(null);

  const list = useQuery({
    queryKey: [...keys.conversations, archived ? "archived" : "live"],
    queryFn: () => api.conversations("CHAT", archived),
  });

  // Opening a new chat creates it server-side first, so the thread screen has
  // a real id to stream into. A failure here keeps you on the list.
  const create = useMutation({
    mutationFn: () => api.newConversation("VEGA_REY"),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: keys.conversations });
      router.push({ pathname: "/chat/[id]", params: { id: res.conversation.id } });
    },
  });

  /* Archive and put back are the same PATCH with the flag turned over. Both
     lists are invalidated, because the chat has moved from one to the other. */
  const move = useMutation({
    mutationFn: (vars: { id: string; archived: boolean }) => api.archive(vars.id, vars.archived),
    onSuccess: () => {
      setActing(null);
      void qc.invalidateQueries({ queryKey: keys.conversations });
    },
  });

  const rows = list.data?.conversations ?? [];

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <LargeTitle title="Chats" />

      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md }}>
        <Button
          label="New chat"
          loading={create.isPending}
          disabled={!online}
          onPress={() => create.mutate()}
        />
        {create.isError ? (
          <Text style={{ color: colors.accent }}>{errorText(create.error)}</Text>
        ) : null}
        <View style={chipRow}>
          <Chip label="Open" on={!archived} onPress={() => setArchived(false)} small />
          <Chip label="Archived" on={archived} onPress={() => setArchived(true)} small />
        </View>
      </View>

      {list.isPending ? (
        <Skeleton rows={5} />
      ) : list.isError ? (
        <ErrorState message={errorText(list.error)} {...errorParts(list.error)} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        archived ? (
          <Empty title="Nothing archived" body="A chat you archive is kept here. Nothing is ever deleted." />
        ) : (
          <Empty
            title="No chats yet"
            body="Ask Vega Rey a question and the thread will be kept here."
            action={{ label: "Start a chat", onPress: () => create.mutate() }}
          />
        )
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl
              refreshing={list.isRefetching}
              onRefresh={() => void list.refetch()}
              tintColor={colors.accent}
            />
          }
        >
          {rows.map((c, i) => (
            <Row
              key={c.id}
              first={i === 0}
              title={c.title || "Untitled chat"}
              meta={[modelName(c.modelId) || c.modelChoice.replace("_", " "), fmtTime(c.updatedAt)]
                .filter(Boolean)
                .join(" · ")}
              onPress={() => router.push({ pathname: "/chat/[id]", params: { id: c.id } })}
              onLongPress={() => setActing(c)}
            />
          ))}
          <Text style={[t.small, { textAlign: "center", paddingTop: space.md }]}>
            Hold a chat for what else you can do with it.
          </Text>
        </ScrollView>
      )}

      <Sheet
        visible={acting !== null}
        onClose={() => setActing(null)}
        title={acting?.title || "Untitled chat"}
        subtitle={archived ? "Archived. Put it back to carry on." : "Open"}
        locked={move.isPending}
      >
        <View style={{ gap: space.sm, paddingBottom: space.md }}>
          <Button
            label="Open it"
            variant="secondary"
            onPress={() => {
              const id = acting!.id;
              setActing(null);
              router.push({ pathname: "/chat/[id]", params: { id } });
            }}
          />
          <Button
            label={archived ? "Put it back" : "Archive it"}
            icon="archive"
            variant={archived ? "secondary" : "quiet"}
            loading={move.isPending}
            onPress={() => move.mutate({ id: acting!.id, archived: !archived })}
          />
          {move.isError ? <Text style={{ color: colors.accent }}>{errorText(move.error)}</Text> : null}
          <Text style={[t.small, { textAlign: "center" }]}>
            {archived
              ? "It goes back to the open list and takes new messages again."
              : "It leaves this list and keeps every message. An archived chat takes no new ones until you put it back."}
          </Text>
        </View>
      </Sheet>
    </Screen>
  );
}
