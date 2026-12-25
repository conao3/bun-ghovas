import { createRequire } from "module";

const F_SETFD = 2;
const FD_CLOEXEC = 1;

function loadSetter(): (fd: number) => void {
  // node-pty spawns with POSIX_SPAWN_CLOEXEC_DEFAULT on macOS; only its Linux path leaks.
  if (process.platform !== "linux") return () => {};
  try {
    const { dlopen } = createRequire(import.meta.url)("bun:ffi") as typeof import("bun:ffi");
    const libc = dlopen("libc.so.6", {
      fcntl: { args: ["int", "int", "int"], returns: "int" },
    });
    return (fd) => {
      if (libc.symbols.fcntl(fd, F_SETFD, FD_CLOEXEC) === -1) {
        console.warn(`could not set close-on-exec on descriptor ${fd}`);
      }
    };
  } catch (error) {
    console.warn("close-on-exec is unavailable; shells inherit other terminals:", error);
    return () => {};
  }
}

/** Keeps a PTY master out of shells spawned later, which could otherwise read it or hold it open. */
export const setCloseOnExec = loadSetter();
