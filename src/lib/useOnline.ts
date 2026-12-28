import { useEffect, useState } from "react";
import { onlineManager } from "@tanstack/react-query";

/** react-query already tracks this; the UI just needs to read it. */
export function useOnline() {
  const [online, setOnline] = useState(() => onlineManager.isOnline());
  useEffect(() => onlineManager.subscribe(setOnline), []);
  return online;
}
