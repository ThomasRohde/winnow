import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root") as HTMLElement;

if (window.top !== window.self) {
  root.textContent = "Open WinNow OS directly.";
} else {
  createRoot(root).render(<App />);
}
