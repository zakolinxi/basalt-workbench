import * as monaco from "monaco-editor";
import { loader } from "@monaco-editor/react";
import editorWorker from "monaco-editor/editor/editor.worker?worker";
import jsonWorker from "monaco-editor/language/json/json.worker?worker";
import tsWorker from "monaco-editor/language/typescript/ts.worker?worker";

let initialized = false;

export function setupMonaco() {
  if (initialized) return;
  initialized = true;
  (self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
    getWorker(_workerId: string, label: string) {
      if (label === "json") return new jsonWorker();
      if (label === "typescript" || label === "javascript") return new tsWorker();
      return new editorWorker();
    },
  };
  loader.config({ monaco });
  monaco.editor.defineTheme("basalt-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "6b6b73", fontStyle: "italic" },
      { token: "keyword", foreground: "c792ea" },
      { token: "string", foreground: "9ece9a" },
      { token: "number", foreground: "f0b429" },
      { token: "type", foreground: "82aaff" },
      { token: "function", foreground: "82aaff" },
    ],
    colors: {
      "editor.background": "#0f0f11",
      "editor.foreground": "#c3c3c9",
      "editorLineNumber.foreground": "#4d4d54",
      "editorLineNumber.activeForeground": "#a9a9b2",
      "editor.selectionBackground": "#31313a",
      "editor.inactiveSelectionBackground": "#26262c",
      "editor.lineHighlightBackground": "#141417",
      "editorCursor.foreground": "#ececef",
      "editorIndentGuide.background1": "#202024",
      "editorIndentGuide.activeBackground1": "#36363d",
      "editorWidget.background": "#141416",
      "editorWidget.border": "#35353b",
      "editorSuggestWidget.background": "#141416",
      "editorSuggestWidget.border": "#35353b",
      "editorHoverWidget.background": "#141416",
      "editorHoverWidget.border": "#35353b",
      "scrollbarSlider.background": "#ffffff14",
      "scrollbarSlider.hoverBackground": "#ffffff24",
      "minimap.background": "#0f0f11",
    },
  });
  monaco.editor.defineTheme("basalt-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "comment", foreground: "686e60", fontStyle: "italic" },
      { token: "keyword", foreground: "81427b" },
      { token: "string", foreground: "32673d" },
      { token: "number", foreground: "805c17" },
      { token: "type", foreground: "2f5fb0" },
      { token: "function", foreground: "2f5fb0" },
    ],
    colors: {
      "editor.background": "#ffffff",
      "editor.foreground": "#383e37",
      "editorLineNumber.foreground": "#696e63",
      "editorLineNumber.activeForeground": "#465347",
      "editor.selectionBackground": "#cbdccd",
      "editor.inactiveSelectionBackground": "#e8e8df",
      "editor.lineHighlightBackground": "#f5f4ec",
      "editorCursor.foreground": "#305c50",
      "editorIndentGuide.background1": "#e4e3da",
      "editorIndentGuide.activeBackground1": "#bbc3b6",
      "editorWidget.background": "#ffffff",
      "editorWidget.border": "#bcbdb1",
      "scrollbarSlider.background": "#43566b24",
      "scrollbarSlider.hoverBackground": "#43566b3d",
      "minimap.background": "#faf9f5",
    },
  });
}
