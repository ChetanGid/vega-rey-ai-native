import type { ColorValue } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { colors } from "../theme/tokens";

/* The Vega Rey mark — the winged form from the Paper & Oxblood boards.
 *
 * Filled rather than stroked, unlike everything in Icon.tsx: a 1.5px outline
 * of a shape this intricate turns to mush below about 40px, and the mark has
 * to hold at 34. */
export function Mark({
  size = 34,
  color = colors.accent,
}: {
  size?: number;
  color?: ColorValue;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M21.6 4C12.3 5 5.6 10 2 19c2.9-1.1 5.3-2.6 7-4.6.1 1.9-.3 3.7-1.2 5.4 3.1-1.8 5.4-4.3 6.8-7.4.5 1.5.7 3 .5 4.6 2.6-3 4-6.5 3.8-10.4C20.4 5.7 21.2 4.8 21.6 4Z"
        fill={color}
      />
      <Circle cx="20.6" cy="19.4" r="1.8" fill={color} />
    </Svg>
  );
}
