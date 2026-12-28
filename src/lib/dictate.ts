import { useCallback, useRef, useState } from "react";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { api, errorText, fileToBase64 } from "./api";

/* Dictation — workflow 5, step 1.
 *
 * The mic is in the composer, not on a screen of its own, and what comes back
 * is text in the box that you can read and fix before sending. The audio goes
 * to POST /conversations/transcribe and is never sent to the model as audio.
 *
 * Probed: the endpoint validates the payload and answers
 *   400 VALIDATION_ERROR "The recording is empty."
 * for a file with no samples in it, so a tap that catches no audio gets a
 * sentence rather than a silent failure.
 *
 * Recording is LOW_QUALITY on purpose: this is speech for a transcriber, and a
 * 44.1 kHz stereo file of someone dictating one sentence is a slow upload on a
 * phone for no gain in the text that comes back. */
export type DictateState = "idle" | "recording" | "working";

export function useDictation(onText: (text: string) => void) {
  const recorder = useAudioRecorder(RecordingPresets.LOW_QUALITY);
  const [state, setState] = useState<DictateState>("idle");
  const [error, setError] = useState<string | null>(null);
  /* The recorder object is stable but its `record()` is not idempotent; this
     guards a double tap on a slow phone. */
  const busy = useRef(false);

  const start = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError(
          perm.canAskAgain
            ? "Vega Rey needs the microphone to take dictation."
            : "Turn the microphone on for Vega Rey in Settings.",
        );
        return;
      }
      /* Without this iOS records through the earpiece route and the file comes
         back almost silent. */
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setState("recording");
    } catch {
      setError("The microphone could not be started.");
    } finally {
      busy.current = false;
    }
  }, [recorder]);

  const stop = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setState("working");
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) {
        setError("Nothing was recorded.");
        setState("idle");
        return;
      }
      const data = await fileToBase64(uri);
      const { text } = await api.transcribe("audio/m4a", data);
      if (text.trim()) onText(text.trim());
      else setError("Nothing was said in that recording.");
    } catch (e) {
      setError(errorText(e, "That could not be transcribed."));
    } finally {
      setState("idle");
      busy.current = false;
    }
  }, [recorder, onText]);

  const cancel = useCallback(async () => {
    try {
      await recorder.stop();
    } catch {
      /* Already stopped; there is nothing to undo. */
    }
    setState("idle");
    setError(null);
  }, [recorder]);

  return { state, error, start, stop, cancel, clearError: () => setError(null) };
}
