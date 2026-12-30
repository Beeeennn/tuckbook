import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  identity,
  requestCode,
  verifyCode,
  signOut,
  validateCloud,
  HttpError,
} from "../src/cloud";
import { Admin } from "../src/Moderation";
import icon from "../public/icon.svg";
import "./admin.css";

function Header({ logout }: { logout?: () => void }) {
  return (
    <header>
      <div className="brand">
        <img src={icon} alt="" width="36" height="36" />
        Snapestry
      </div>
      {logout && (
        <button className="soft" onClick={logout}>
          Sign out
        </button>
      )}
    </header>
  );
}

function StaffLogin({ signedIn }: { signedIn: () => void }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (sent) {
        await verifyCode(email.trim(), code, true);
        signedIn();
      } else {
        await requestCode(email.trim());
        setSent(true);
      }
    } catch (err) {
      if (err instanceof HttpError && err.status === 429)
        setError("Too many attempts. Please wait before trying again.");
      else if (
        err instanceof DOMException &&
        ["SecurityError", "QuotaExceededError"].includes(err.name)
      )
        setError("Allow site storage in this tab before signing in.");
      else
        setError(
          sent
            ? "Could not verify this code. Check your latest email or request a new code."
            : "Could not send a code. Check your email address and connection, then try again.",
        );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form onSubmit={submit}>
        <p className="kicker">Moderation</p>
        <h1>{sent ? "Check your inbox" : "Staff sign-in"}</h1>
        <p>
          {sent
            ? `Enter the six-digit code sent to ${email.trim()}.`
            : "Use the email address linked to your Snapestry moderator account."}
        </p>
        {sent ? (
          <label key="code">
            Email code
            <input
              autoFocus
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              disabled={busy}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
        ) : (
          <label key="email">
            Email address
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              disabled={busy}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Please wait…" : sent ? "Verify code" : "Send code"}
        </button>
        {sent && (
          <button
            className="link"
            disabled={busy}
            type="button"
            onClick={() => {
              setSent(false);
              setCode("");
              setError("");
            }}
          >
            Resend or change email
          </button>
        )}
      </form>
      <p>
        Need help?{" "}
        <a href="mailto:support@snapestry.co.uk">support@snapestry.co.uk</a>
      </p>
    </main>
  );
}

function StaffPage() {
  const [session, setSession] = useState<"login" | "checking" | "leaving">(
    () => (identity() ? "checking" : "login"),
  );
  try {
    validateCloud();
  } catch {
    return (
      <>
        <Header />
        <main>
          <p role="alert">
            Staff sign-in is unavailable on this site. Contact
            support@snapestry.co.uk.
          </p>
        </main>
      </>
    );
  }
  if (session === "leaving") return <p role="status">Signing out…</p>;
  if (session === "login")
    return (
      <>
        <Header />
        <StaffLogin signedIn={() => setSession("checking")} />
      </>
    );
  // This state only enables an authenticated request. The server decides who can see reports.
  return (
    <Admin
      header={
        <Header
          logout={() => {
            setSession("leaving");
            void signOut();
          }}
        />
      }
    />
  );
}

createRoot(document.getElementById("root")!).render(<StaffPage />);
