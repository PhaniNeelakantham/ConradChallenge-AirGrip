import { useBackgroundMotion } from "../data/backgroundMotion";

// The pastel wave picture along the bottom of the main screens, sliding slowly
// sideways and looping seamlessly (see .bg-waves in index.css).
export default function WaveBackground() {
  const moving = useBackgroundMotion();
  return (
    <div className={`bg-waves${moving ? "" : " is-still"}`} aria-hidden="true">
      <div className="bg-waves-layer" />
    </div>
  );
}
