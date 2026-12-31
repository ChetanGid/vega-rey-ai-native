import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { colors } from "../theme/tokens";

/* Line icons, drawn as paths. A 500 kB icon font for a dozen glyphs is not a
 * trade worth making, and these match the 1.5px stroke on the boards.
 *
 * Every glyph is drawn inside the same optical box — x and y from 4 to 20 of
 * the 24-unit viewBox. That is what makes a row of them line up: an icon that
 * fills 18 units next to one that fills 12 reads as two different sizes even
 * though both are rendered at `size`. Keep new glyphs inside 4..20. */
const PATHS = {
  home: "M4 11.2 12 4.5l8 6.7M6.3 9.6V20h11.4V9.6",
  /* An inbox tray, not an envelope: an envelope beside the chat bubble reads
   * as a second mailbox. A request lands in a tray. */
  requests:
    "M4 14h4.4l1.4 2.4h4.4L15.6 14H20M4 14l2.6-8.6a1 1 0 0 1 1-.7h8.8a1 1 0 0 1 1 .7L20 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z",
  tasks: "M6 4.5h12A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5Z M8.4 12.3l2.6 2.6 4.6-5",
  /* Three dots alone are a 2px sliver beside a 16px house. The ring gives the
   * glyph the same optical mass as the rest of the row. */
  more: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM9.4 12a.4.4 0 1 1-.8 0 .4.4 0 1 1 .8 0M12.4 12a.4.4 0 1 1-.8 0 .4.4 0 1 1 .8 0M15.4 12a.4.4 0 1 1-.8 0 .4.4 0 1 1 .8 0",
  /* The Face ID bracket. Drawn in the same 4..20 box as the tab glyphs. */
  faceId:
    "M4 8.5V6a2 2 0 0 1 2-2h2.5M20 8.5V6a2 2 0 0 0-2-2h-2.5M4 15.5V18a2 2 0 0 0 2 2h2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M9 10v2M15 10v2M9.5 15.5s1 1 2.5 1 2.5-1 2.5-1",
  chevron: "m9 6 6 6-6 6",
  /* The same stroke mirrored about x=12. A component cannot flip a glyph
     here — Icon takes no style — so the other direction is its own path. */
  chevronBack: "m15 6-6 6 6 6",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 2.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  eyeOff: "M4 4l16 16M9.9 5.8A9.8 9.8 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.2 4.1M6.5 7.9A17 17 0 0 0 2.5 12S6 18.5 12 18.5c.9 0 1.7-.1 2.5-.4M9.9 9.9a2.5 2.5 0 0 0 3.4 3.4",
  chat: "M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v7a2.5 2.5 0 0 1-2.5 2.5h-6l-4 3v-3h-1A2.5 2.5 0 0 1 4 14.5Z",
  send: "m4 12 16-8-6.5 16L11 13 4 12Z",
  /* The eight-point star the boards put beside "Ask Vega Rey". Eight strokes
     from a common centre, longest on the axes, so it reads as a spark and not
     as an asterisk at 17px. */
  spark:
    "M12 4v4M12 16v4M4 12h4M16 12h4M6.7 6.7l2.8 2.8M14.5 14.5l2.8 2.8M17.3 6.7l-2.8 2.8M9.5 14.5l-2.8 2.8",
  stop: "M7 7h10v10H7z",
  plus: "M12 5v14M5 12h14",
  /* A plain tick, sized to the same 4..20 box so it sits level with the
     rest of a row rather than floating. */
  tick: "M5.5 12.5 10 17l8.5-9",
  /* The counterpart to `tick`, for a decision that went the other way. `stop`
     is a filled square: at seal size it reads as a glyph that failed to load,
     not as "declined". */
  cross: "M7 7l10 10M17 7 7 17",
  /* A padlock and a bell, both drawn to the same 4..20 box. The lock's shackle
     stops at 4.5 and the bell's clapper at 19.5, so neither looks a size
     larger than the tick it sits beside. */
  lock: "M6 10.5h12v9H6zM9 10.5V7.5a3 3 0 0 1 6 0v3",
  /* A microphone: capsule, cradle and stem, in the same 4..20 box. */
  mic: "M12 4.5a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-5 0V7A2.5 2.5 0 0 1 12 4.5ZM6.5 11a5.5 5.5 0 0 0 11 0M12 16.5V20",
  bell: "M6.5 10a5.5 5.5 0 0 1 11 0c0 3.5 1.5 5.1 1.5 5.1H5S6.5 13.5 6.5 10ZM10 18.1a2 2 0 0 0 4 0",
  // Hand it on: two lanes going opposite ways, inside the same 4..20 box as
  // the rest, so it sits level with the other composer buttons.
  swap: "M5 9.5h11l-3.2-3.2M19 14.5H8l3.2 3.2",
  // A sheet with its corner turned down, in the same 4..20 box as the rest.
  file: "M7 4h7l4 4v12H7zM14 4v4h4",
  // A star, for the one thing on a task that is a judgement rather than a fact.
  star: "M12 4.5l2.3 4.9 5.2.7-3.8 3.7.9 5.2-4.6-2.5-4.6 2.5.9-5.2L4.5 10l5.2-.7z",
  // Workflow 18 — the toolbar under an answer, and the chat list's archive.
  // All six drawn to the same 4..20 box as the rest, so a row of them is level.
  copy: "M8.5 8.5h11v11h-11zM5.5 15.5h-1v-11h11v1",
  sound: "M5 9.5h3l4-3.5v12l-4-3.5H5zM15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10",
  thumbUp: "M7 20V10l4.5-6 1 1-1 5h5.5l-1.5 10z",
  thumbDown: "M17 4v10l-4.5 6-1-1 1-5H7l1.5-10z",
  retry: "M19 12a7 7 0 1 1-2.3-5.2M19 4v4h-4",
  archive: "M4 6.5h16v3H4zM5.5 9.5h13v10h-13zM10 13.5h4",
  // A paper clip for the composer, and a frame for a picture that came back.
  clip: "M15.5 10v6a3.5 3.5 0 0 1-7 0V8a2.3 2.3 0 0 1 4.6 0v7.5a1.2 1.2 0 0 1-2.4 0V10",
  image: "M4.5 5.5h15v13h-15zM4.5 15l4-4 3.5 3.5 3-2.5 4 3.5M15 9.3a.8.8 0 1 1-1.6 0 .8.8 0 0 1 1.6 0",
  /* Six glyphs for the actions that used to be words.
   *
   * Four of them are "make a new X", and a bare plus said that four times
   * over without ever saying what X was — which is why the plus on Projects,
   * People and Proposals was unreadable in the first place. So each carries
   * its subject at the left and the same small plus at the lower right: a
   * checked square for a task, a folder for a project, a head and shoulders
   * for a person, a sheet for a proposal. The plus sits in the same place in
   * all four so a row of them reads as one family.
   *
   * All inside the 4..20 box, like the rest. */
  addTask: "M5.5 5h7A1.5 1.5 0 0 1 14 6.5v6M4 8v6.5A1.5 1.5 0 0 0 5.5 16h6M6.8 10.3l1.9 1.9 3.4-3.8M17 13.5v5.5M14.2 16.2h5.5",
  addProject: "M4 7.4A1.4 1.4 0 0 1 5.4 6h3l1.4 1.8h4.3A1.4 1.4 0 0 1 15.5 9.2V12M4 12v3.6A1.4 1.4 0 0 0 5.4 17h6.1M17 13.5v5.5M14.2 16.2h5.5",
  addPerson: "M12 8.4a2.7 2.7 0 1 1-5.4 0 2.7 2.7 0 0 1 5.4 0ZM4.3 17.4c0-2.7 2.1-4.1 5-4.1 1 0 1.9.2 2.6.5M17 13.5v5.5M14.2 16.2h5.5",
  addProposal: "M5.4 5h6l3 3v4M5.4 5A1.4 1.4 0 0 0 4 6.4v9.2A1.4 1.4 0 0 0 5.4 17h6.1M11.4 5v3h3M17 13.5v5.5M14.2 16.2h5.5",
  /* A plain folder, for going to the projects rather than making one. */
  folder: "M4 7.4A1.4 1.4 0 0 1 5.4 6h3l1.4 1.8h4.8A1.4 1.4 0 0 1 16 9.2v6.4A1.4 1.4 0 0 1 14.6 17H5.4A1.4 1.4 0 0 1 4 15.6Z",
  /* Three rules, for "show me all of them". Shorter at the foot so it reads
     as a list that continues rather than a stack of equal bars. */
  list: "M4.5 7.5h15M4.5 12h15M4.5 16.5h9",
  /* Save a copy of something: an arrow onto a line, not a cloud. */
  download: "M12 4v11m-4-4 4 4 4-4M5 19.5h14",
  /* The three ways in on the "Create an account" screen. A head and
     shoulders, a building, a case: each drawn in the same 4..20 box so the
     three cards read as one row and not three sizes. `addPerson` already
     exists and is not these — it carries a plus, which means "add someone
     to your team", not "this is a person". */
  person: "M15.5 8.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM4.5 19.5c0-3.4 3.2-5.2 7.5-5.2s7.5 1.8 7.5 5.2",
  building:
    "M4.5 19.5V6.5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v13M13.5 19.5V11h5a1 1 0 0 1 1 1v7.5M4 19.5h16M7.5 9h3M7.5 12.5h3M7.5 16h3",
  briefcase: "M4.5 8.5h15v10h-15ZM9 8.5V6.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M4.5 13h15",
  /* The freelancer tab bar. A board of panes, and a wallet with its flap —
     both inside 4..20 like the rest, so they sit level with briefcase. */
  board: "M4.5 5.5h6v6h-6zM13.5 5.5h6v4h-6zM4.5 14.5h6v4h-6zM13.5 12.5h6v6h-6z",
  wallet: "M4.5 8a1.5 1.5 0 0 1 1.5-1.5h11A1.5 1.5 0 0 1 18.5 8M4.5 8v9A1.5 1.5 0 0 0 6 18.5h12a1.5 1.5 0 0 0 1.5-1.5v-2.5M4.5 8h13.5a1.5 1.5 0 0 1 1.5 1.5V12h-4a1.5 1.5 0 0 0 0 3h4",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 24,
  color = colors.muted,
}: {
  name: IconName;
  size?: number;
  color?: ColorValue;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d={PATHS[name]}
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
