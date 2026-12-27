// The one-time question before a visitor's first run of code: whether they accept the terms
// (src/pages/Terms.tsx). src/runner/client.ts asks it before every request to the runner, so no
// program is sent without a yes. The interface asks it first (askToAgree), before anything says
// "Running" or a clock starts. src/components/AgreementDialog.tsx shows it.

/**
 * The version of the terms a visitor accepts. Raising it asks everyone again, so raise it only
 * for a change to the terms that matters to people, not for wording or a typo.
 */
export const TERMS_VERSION = 1;

/**
 * Where the answer is saved, in this browser only. It has its own key, outside the progress in
 * src/state/store.ts, so it's never in a transfer link, a progress file or GitHub sync.
 */
export const AGREEMENT_KEY = "rustarena-agreement";

/** Whether a saved answer is a yes to this version of the terms. Anything damaged is no answer. */
export function accepts(saved: string | null, version = TERMS_VERSION): boolean {
  try {
    const a = JSON.parse(saved ?? "null");
    return Number.isInteger(a?.version) && a.version >= version && typeof a.date === "string" && !Number.isNaN(Date.parse(a.date));
  } catch {
    return false;
  }
}

/** A yes on this page counts until it closes, also when the browser blocks storage. */
let agreedHere = false;

export function hasAgreed(): boolean {
  if (agreedHere) return true;
  try {
    return accepts(localStorage.getItem(AGREEMENT_KEY));
  } catch {
    return false; // storage blocked
  }
}

/** Set while the question is on screen: tells whoever asked. */
let settle: ((agreed: boolean) => void) | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export const isAsking = () => settle !== null;

export function subscribeAsking(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/**
 * Resolves to true when code may run: at once if the visitor accepted the terms before, else once
 * they choose "I agree". False means they chose not to, which isn't an error or a try: the caller
 * stops and leaves everything as it was. While the question is open, a second caller gets false,
 * so one answer never starts two runs.
 */
export function askToAgree(): Promise<boolean> {
  if (hasAgreed()) return Promise.resolve(true);
  if (settle) return Promise.resolve(false);
  return new Promise((resolve) => {
    settle = resolve;
    changed();
  });
}

/** The visitor's answer to the open question. Does nothing when none is open. */
export function answerAgreement(agreed: boolean) {
  if (!settle) return;
  const done = settle;
  settle = null;
  if (agreed) {
    agreedHere = true;
    try {
      localStorage.setItem(AGREEMENT_KEY, JSON.stringify({ version: TERMS_VERSION, date: new Date().toISOString() }));
    } catch {
      /* storage full or blocked: remembered until the page closes */
    }
  }
  changed();
  done(agreed);
}
