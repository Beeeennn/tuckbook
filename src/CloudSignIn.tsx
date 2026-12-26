import { useBack } from "./navigation";
import { appName } from "../mobile/shared/brand";
import { useState } from "react";
import {
  resumeClaim,
  identity,
  register,
  hasProfile,
  requestCode,
  signOut,
  verifyCode,
} from "./cloud";
import { Logo } from "./ui";

export function EntryHeader({
  guest,
  pending = false,
}: {
  guest?: string;
  pending?: boolean;
}) {
  return (
    <header className="entryHeader">
      <Logo />
      <button
        className="primary"
        disabled={pending}
        onClick={() => {
          const field =
            document.querySelector<HTMLInputElement>(".cloudAuth input");
          if (field) {
            field.focus();
            field.scrollIntoView({ block: "center" });
            return;
          }
          if (guest || location.pathname.startsWith("/e/"))
            resumeClaim(guest || "");
          else location.assign("/");
        }}
      >
        {identity() ? "My events" : "Sign in"}
      </button>
    </header>
  );
}
export function CloudSignIn({
  profile = false,
  finish,
  back,
  repeat,
}: {
  profile?: boolean;
  finish?: () => Promise<void>;
  back?: () => void;
  repeat?: () => void;
}) {
  const [verified, markVerified] = useState(false);
  const [needsName, askName] = useState(profile);
  async function proceed() {
    if (!(await hasProfile())) {
      setName(identity()?.email.split("@")[0].slice(0, 80) || "");
      askName(true);
    } else await finish!();
  }
  const [email, setEmail] = useState(""),
    [sent, setSent] = useState(false),
    [otp, setOtp] = useState("");
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [name, setName] = useState(
      identity()?.email.split("@")[0].slice(0, 80) || "",
    );
  const user = (needsName || verified) && identity();
  function changeEmail() {
    setSent(false);
    setOtp("");
    fail("");
  }
  useBack("otp", sent && !user, () => {
    if (!busy) changeEmail();
  });
  const title = needsName
    ? "Choose the name your group will see"
    : verified
      ? "Email verified"
      : sent
        ? "Check your inbox"
        : `Sign in to ${appName}`;
  return (
    <>
      {!finish && <EntryHeader />}
      <main className="center entryBody">
        <form
          className="panel cloudAuth"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (busy) return;
            wait(true);
            fail("");
            try {
              if (!user) {
                if (!sent) {
                  await requestCode(email.trim());
                  setSent(true);
                } else {
                  await verifyCode(email.trim(), otp.trim(), !!finish);
                  if (finish) {
                    markVerified(true);
                    await proceed();
                  } else location.reload();
                }
              } else if (needsName) {
                await register(name.trim());
                if (finish) await finish();
                else location.reload();
              } else await proceed();
            } catch (err) {
              fail(err instanceof Error ? err.message : "Try again.");
            } finally {
              wait(false);
            }
          }}
        >
          <h1>{title}</h1>
          {user ? (
            <>
              <p>{user.email}</p>
              {needsName ? (
                <>
                  <label>
                    Group name
                    <input
                      required
                      maxLength={80}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label className="row">
                    <input required type="checkbox" /> I’ll only share photos I
                    have permission to use.
                  </label>
                </>
              ) : (
                <p>Your email is verified. You can finish saving now.</p>
              )}
            </>
          ) : sent ? (
            <>
              <p>Enter the sign-in code sent to {email}.</p>
              <label>
                Email code
                <input
                  autoComplete="one-time-code"
                  autoFocus
                  inputMode="numeric"
                  required
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              <p>We'll email you a 6-digit code. You won’t need a password.</p>
              <label>
                Email address
                <input
                  required
                  autoComplete="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <small>
                No public profile, no people search, and no ads. Other guests
                and the host won’t see your email address.
              </small>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy
              ? "Please wait…"
              : needsName
                ? "Save name"
                : verified
                  ? "Retry"
                  : sent
                    ? "Verify code"
                    : "Send code"}
          </button>
          {!user && sent && (
            <button type="button" className="link" onClick={changeEmail}>
              Resend or change email
            </button>
          )}
          {repeat && !user && !sent && (
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={repeat}
            >
              Repeat tutorial
            </button>
          )}
          {back && !user && (
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={back}
            >
              Back
            </button>
          )}
          {user && error && finish && (
            <button
              type="button"
              className="soft"
              onClick={() => location.reload()}
            >
              Go to my events
            </button>
          )}
          {user && (
            <button
              type="button"
              className="link"
              onClick={() => void signOut()}
            >
              Sign out
            </button>
          )}
        </form>
      </main>
    </>
  );
}
