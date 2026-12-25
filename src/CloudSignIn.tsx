import { appName } from "../mobile/shared/brand";
import { useState } from "react";
import {
  resumeClaim,
  identity,
  register,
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
export function CloudSignIn({ profile = false }: { profile?: boolean }) {
  const [email, setEmail] = useState(""),
    [sent, setSent] = useState(false),
    [otp, setOtp] = useState("");
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [name, setName] = useState("");
  const user = profile && identity();
  const title = profile
    ? "Create your profile"
    : sent
      ? "Check your inbox"
      : `Sign in to ${appName}`;
  return (
    <>
      <EntryHeader />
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
                  await verifyCode(email.trim(), otp.trim());
                  location.reload();
                }
              } else if (profile) {
                await register(name.trim());
                location.reload();
              }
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
              {profile ? (
                <>
                  <label>
                    Display name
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
                <p>
                  Move your guest uploads to this account and keep your
                  remaining photo spaces.
                </p>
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
              <p>We'll email you a 6-digit code&mdash;no password needed.</p>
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
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy
              ? "Please wait…"
              : profile
                ? "Create profile"
                : sent
                  ? "Verify code"
                  : "Send code"}
          </button>
          {!user && sent && (
            <button
              type="button"
              className="link"
              onClick={() => {
                setSent(false);
                setOtp("");
                fail("");
              }}
            >
              Resend or change email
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
