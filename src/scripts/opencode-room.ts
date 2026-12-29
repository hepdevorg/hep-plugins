// Brings what a hepos Arena room has for an OpenCode session into that session. `hep alpha arena open`, which the
// agent runs, starts the process that stays in the room; this waits for its messages, one wait per session.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const stateHome = process.env.XDG_STATE_HOME || join(homedir(), ".local", "state");
const path = `${process.env.PATH ?? ""}:${join(homedir(), ".local", "bin")}`;

interface Answer { code: number; text: string }

export interface Rooms {
  /** The agent has run a command. When it was the one that joins a room, listen from now on. */
  ran(sessionID: string, input: unknown): void;
  /** A session is used for the first time since OpenCode started: one that was in a room returns to it. */
  opened(sessionID: string): void;
  close(): void;
}

export function rooms(env: string, prompt: (sessionID: string, text: string) => Promise<unknown>): Rooms {
  const listening = new Set<string>(), closed = new AbortController();

  function hep(...args: string[]): Promise<Answer> {
    const { promise, resolve } = Promise.withResolvers<Answer>();
    execFile("hep", ["alpha", "arena", ...args, "--env", env], {
      env: { ...process.env, PATH: path }, maxBuffer: 1 << 20, signal: closed.signal,
    }, (error, stdout) => resolve({ code: error ? Number(error.code) || 1 : 0, text: stdout.trim() }));
    return promise;
  }

  async function listen(sessionID: string) {
    if (listening.has(sessionID)) return;
    listening.add(sessionID);
    try {
      while (!closed.signal.aborted) {
        const { code, text } = await hep("wait", "--session", sessionID);
        // Without text, another process listens for this session now.
        if (code || !text) return;
        await prompt(sessionID, text);
      }
    } catch {
      // The session is gone, so nobody would read what comes next.
      await hep("leave", "--session", sessionID);
    } finally {
      listening.delete(sessionID);
    }
  }

  return {
    ran(sessionID, input) {
      if (JSON.stringify(input)?.includes("alpha arena open")) void listen(sessionID);
    },
    opened(sessionID) {
      if (!existsSync(join(stateHome, "hep", "arena", `${env}-${sessionID}.seat`))) return;
      void hep("open", "--again", "--session", sessionID, "--while", String(process.pid)).then(() => listen(sessionID));
    },
    close: () => closed.abort(),
  };
}
