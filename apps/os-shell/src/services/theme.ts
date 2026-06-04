import type { ThemeTokens } from "@winnow/os-api";

export const systemFontFamily = "Arial, Helvetica, sans-serif";

export const defaultTheme: ThemeTokens = {
  mode: "light",
  accent: "#4f7cff",
  colors: {
    bg: "#e9eefb",
    surface: "#ffffff",
    text: "#16203a",
    subtext: "#5b6880",
    border: "#d4ddef",
    accent: "#4f7cff",
    danger: "#e5484d"
  },
  radius: { sm: 8, md: 12, lg: 18 },
  density: "comfortable",
  motion: "full",
  fontFamily: systemFontFamily
};

export const darkTheme: ThemeTokens = {
  ...defaultTheme,
  mode: "dark",
  accent: "#6f9bff",
  colors: {
    bg: "#080b16",
    surface: "#141b2d",
    text: "#eef3ff",
    subtext: "#9aa7c4",
    border: "#27324a",
    accent: "#6f9bff",
    danger: "#ff6b6b"
  }
};

/** Curated accent palette surfaced as swatches in Settings. */
export const accentPresets: readonly string[] = [
  "#4f7cff",
  "#7c5cff",
  "#e0489d",
  "#f5793b",
  "#16b486",
  "#0fb5c4"
];

export function withAccent(theme: ThemeTokens, accent: string): ThemeTokens {
  return { ...theme, accent, colors: { ...theme.colors, accent } };
}

export function withSystemFont(theme: ThemeTokens): ThemeTokens {
  return { ...theme, fontFamily: systemFontFamily };
}
