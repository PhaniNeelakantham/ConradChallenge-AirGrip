// AirGrip's 3D-cartoon pictures (hand, cloud, trophy, clipboard, shield).
// Decorative: the text next to each one says what it means, so screen readers skip it.
import hand from "../assets/illustrations/hand.webp";
import cloud from "../assets/illustrations/cloud.webp";
import trophy from "../assets/illustrations/trophy.webp";
import clipboard from "../assets/illustrations/clipboard.webp";
import shield from "../assets/illustrations/shield.webp";

const ART = {
  hand: { src: hand, ratio: 357 / 353 },
  cloud: { src: cloud, ratio: 411 / 614 },
  trophy: { src: trophy, ratio: 447 / 435 },
  clipboard: { src: clipboard, ratio: 563 / 462 },
  shield: { src: shield, ratio: 490 / 458 },
};

export default function Illustration({ name, size = 160, className = "" }) {
  const art = ART[name];
  return (
    <img
      className={`illo ${className}`}
      src={art.src}
      alt=""
      aria-hidden="true"
      width={size}
      height={Math.round(size * art.ratio)}
      draggable="false"
    />
  );
}
