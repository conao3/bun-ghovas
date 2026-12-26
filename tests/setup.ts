import { readFile } from "node:fs/promises";

globalThis.Bun = {
  file: (path: string) => ({
    text: () => readFile(path, "utf-8"),
  }),
} as typeof Bun;
