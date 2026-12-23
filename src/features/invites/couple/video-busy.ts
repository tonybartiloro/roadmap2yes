import { createContext } from "react";

/** True while the video is being made: the phone draws that one only, so a preview inside stays on its still card. */
export const VideoBusy = createContext(false);
