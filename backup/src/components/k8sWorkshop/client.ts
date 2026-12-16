// What the workspace needs from whatever runs the learner's seat. The page never
// guesses: if a client cannot say something, the page shows that it does not know.

export type SeatState = 'checking' | 'off' | 'starting' | 'running' | 'stopping' | 'failed';

export interface SeatStatus {
  state: SeatState;
  /** Modules the checker has passed in this seat. */
  passed: string[];
  detail?: string;
}

export interface CheckResult {
  passed: boolean;
  feedback: string;
}

export interface TerminalLink {
  send: (data: string) => void;
  resize: (cols: number, rows: number) => void;
  close: () => void;
}

export interface TerminalEvents {
  onData: (chunk: Uint8Array) => void;
  onOpen: () => void;
  onClose: () => void;
}

export interface SeatClient {
  status: () => Promise<SeatStatus>;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  check: (moduleId: string) => Promise<CheckResult>;
  readFile: (path: string) => Promise<string>;
  writeFile: (path: string, text: string) => Promise<void>;
  openTerminal: (size: { cols: number; rows: number }, events: TerminalEvents) => TerminalLink;
}
