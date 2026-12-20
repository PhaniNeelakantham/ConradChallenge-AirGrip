import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "./index.css";
import TherapistWorkspace from "./clinic/TherapistWorkspace.jsx";
import { registerClinicWorker } from "./clinic/notifications";

// AirGrip Clinic, the therapist app (served at /therapist)
registerClinicWorker();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <TherapistWorkspace />
  </StrictMode>
);
