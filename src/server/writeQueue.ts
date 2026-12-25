export interface WriteQueue {
  /** Returns false, leaving the queue unchanged, when the data would exceed the capacity. */
  push(data: Buffer): boolean;
  flush(): void;
  byteLength(): number;
}

/** Orders writes to a non-blocking descriptor and keeps whatever it does not accept yet. */
export function createWriteQueue(
  write: (data: Buffer) => number,
  capacityBytes: number,
): WriteQueue {
  let chunks: Buffer[] = [];
  let size = 0;

  function flush() {
    while (chunks.length > 0) {
      let written: number;
      try {
        written = write(chunks[0]!);
      } catch (error) {
        const { code } = error as NodeJS.ErrnoException;
        if (code === "EINTR") continue;
        if (code === "EAGAIN" || code === "EWOULDBLOCK") return;
        chunks = [];
        size = 0;
        return;
      }
      if (written === 0) return;
      size -= written;
      if (written === chunks[0]!.byteLength) chunks.shift();
      else chunks[0] = chunks[0]!.subarray(written);
    }
  }

  return {
    push(data) {
      if (size + data.byteLength > capacityBytes) return false;
      if (data.byteLength === 0) return true;
      chunks.push(data);
      size += data.byteLength;
      flush();
      return true;
    },
    flush,
    byteLength: () => size,
  };
}
