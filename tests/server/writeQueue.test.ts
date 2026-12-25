import { describe, expect, it } from "vitest";
import { createWriteQueue } from "../../src/server/writeQueue";

function failure(code: string) {
  return Object.assign(new Error(code), { code });
}

function descriptor(limit = Infinity) {
  const state = { room: limit, received: "", error: null as Error | null };
  const write = (data: Buffer) => {
    if (state.error) throw state.error;
    if (state.room === 0) throw failure("EAGAIN");
    const accepted = data.subarray(0, state.room);
    state.room -= accepted.byteLength;
    state.received += accepted.toString();
    return accepted.byteLength;
  };
  return { state, write };
}

describe("createWriteQueue", () => {
  it("keeps the rest of a short write and preserves the order of later input", () => {
    const { state, write } = descriptor(3);
    const queue = createWriteQueue(write, 100);
    expect(queue.push(Buffer.from("hello"))).toBe(true);
    expect(queue.push(Buffer.from(" world"))).toBe(true);
    expect(state.received).toBe("hel");
    expect(queue.byteLength()).toBe(8);
    state.room = 4;
    queue.flush();
    expect(state.received).toBe("hello w");
    state.room = 100;
    queue.flush();
    expect(state.received).toBe("hello world");
    expect(queue.byteLength()).toBe(0);
  });

  it("rejects input beyond the capacity without dropping what is pending", () => {
    const { state, write } = descriptor(0);
    const queue = createWriteQueue(write, 5);
    expect(queue.push(Buffer.from("1234"))).toBe(true);
    expect(queue.push(Buffer.from("56"))).toBe(false);
    state.room = 100;
    queue.flush();
    expect(state.received).toBe("1234");
  });

  it("retries interrupted writes and discards input when the descriptor fails", () => {
    const { state, write } = descriptor();
    let interrupted = false;
    const queue = createWriteQueue((data) => {
      if (!interrupted) {
        interrupted = true;
        throw failure("EINTR");
      }
      return write(data);
    }, 100);
    queue.push(Buffer.from("ok"));
    expect(state.received).toBe("ok");
    state.error = failure("EIO");
    queue.push(Buffer.from("lost"));
    expect(queue.byteLength()).toBe(0);
  });
});
