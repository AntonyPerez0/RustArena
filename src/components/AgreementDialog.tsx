import { useLayoutEffect, useRef, useSyncExternalStore, type MouseEvent } from "react";
import { useLocation } from "react-router";
import { answerAgreement, isAsking, subscribeAsking } from "../lib/agreement";
import { Link } from "../lib/router";
import { isCustomRunner, runnerName } from "../runner/client";

/** The question before a visitor's first run of code (src/lib/agreement.ts), shown while it's open. */
export default function AgreementDialog() {
  const asking = useSyncExternalStore(subscribeAsking, isAsking, () => false);
  return asking ? <Question /> : null;
}

function Question() {
  const box = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  const openedOn = useRef(pathname);

  useLayoutEffect(() => {
    const d = box.current!;
    d.showModal();
    // The focus starts on the dialog, not on a button: a held Enter or Ctrl+Enter must not answer.
    d.focus();
    d.scrollTop = 0; // showModal scrolls to its first link when the text is long
    // Keys belong to the dialog while it's open. The page has shortcuts of its own: in a
    // Deathmatch run, Escape leaves the run.
    const keep = (e: KeyboardEvent) => e.stopPropagation();
    window.addEventListener("keydown", keep, true);
    return () => {
      window.removeEventListener("keydown", keep, true);
      d.close(); // gives the focus back to where it was
    };
  }, []);

  // Going back to another page is "Not now": the program that was about to run isn't on screen anymore.
  useLayoutEffect(() => {
    if (pathname === openedOn.current) return;
    box.current?.close();
    answerAgreement(false);
  }, [pathname]);

  // The second click of a double-click on Run can land on a button here. It isn't an answer.
  const choose = (agreed: boolean) => (e: MouseEvent) => {
    if (e.detail < 2) answerAgreement(agreed);
  };

  return (
    <dialog
      ref={box}
      className="agree"
      tabIndex={-1}
      aria-labelledby="agree-h"
      aria-describedby="agree-text"
      // Escape, or a phone's back button. Answered here, not when the browser reports the dialog
      // closed: that comes a moment later, and keys pressed in between would be lost.
      onCancel={(e) => {
        e.preventDefault();
        answerAgreement(false);
      }}
      // Closed in any other way.
      onClose={(e) => {
        if (!e.currentTarget.open) answerAgreement(false);
      }}
    >
      <h2 id="agree-h">Before you run code</h2>
      <div id="agree-text">
        <ul>
          <li>You are responsible for the code you run and for what it does.</li>
          <li>Don't use RustArena to attack, harm or deceive anyone, or to break the law.</li>
          <li>RustArena comes without warranty, and its author's liability is limited as far as the law allows.</li>
          <li>Your code is sent to {isCustomRunner() ? `${runnerName()}, the runner you chose in Settings,` : `the ${runnerName()}`} to be compiled and run.</li>
        </ul>
        <p>
          By choosing "I agree", you accept the{" "}
          <Link to="/terms" target="_blank" rel="noopener">
            Terms<span className="visually-hidden"> (opens in a new tab)</span>
          </Link>
          .
        </p>
      </div>
      <div className="actions">
        <button className="btn btn-primary" onClick={choose(true)}>
          I agree
        </button>
        <button className="btn" onClick={choose(false)}>
          Not now
        </button>
      </div>
    </dialog>
  );
}
