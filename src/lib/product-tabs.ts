/** The product page's tabs, in order. `?tab=specs` opens one directly. */
export const EDITOR_TABS = ["info", "colours", "specs", "seo"] as const;
export type EditorTab = (typeof EDITOR_TABS)[number];

export const editorTab = (value: unknown): EditorTab => EDITOR_TABS.find((t) => t === value) ?? "info";
