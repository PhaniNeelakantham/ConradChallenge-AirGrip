import { useState } from "react";
import { Building2, Eye, EyeOff, KeyRound, LoaderCircle, MailCheck, Ticket } from "lucide-react";
import {
  createOrganization,
  joinWithInvite,
  sendPasswordReset,
  setNewPassword,
  signIn,
  signOut,
  signUp,
  useStaff,
} from "../backend/staff";

const MIN_PASSWORD = 8;

function Field({ id, label, ...props }) {
  return (
    <>
      <label className="form-label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="form-input" {...props} />
    </>
  );
}

// Sign-in style: the label is read out but the placeholder shows it
function QuietField({ id, label, ...props }) {
  return (
    <>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="form-input auth-input" placeholder={label} {...props} />
    </>
  );
}

function PasswordField({ id, label = "Password", ...props }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="auth-password">
      <QuietField id={id} label={label} type={shown ? "text" : "password"} {...props} />
      <button
        type="button"
        className="auth-eye"
        onClick={() => setShown(!shown)}
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
      >
        {shown ? <EyeOff size={22} aria-hidden="true" /> : <Eye size={22} aria-hidden="true" />}
      </button>
    </div>
  );
}

// Runs an async action with a busy state and a friendly error
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = (fn) => async (e) => {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err.message || "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function Submit({ busy, children }) {
  return (
    <button className="btn btn-primary btn-block auth-submit" disabled={busy}>
      {busy && <LoaderCircle size={18} className="spin" aria-hidden="true" />} {children}
    </button>
  );
}

function SignIn({ onLocalOnly, onSample }) {
  const [mode, setMode] = useState("in"); // in | up | reset
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [sent, setSent] = useState(null); // "confirm" | "reset"
  const { busy, error, setError, run } = useAction();

  const switchTo = (next) => {
    setMode(next);
    setError("");
  };

  const submit = run(async () => {
    if (mode === "reset") {
      await sendPasswordReset(email);
      setSent("reset");
    } else if (mode === "up") {
      if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters for the password.`);
      if (await signUp(email, password, name)) setSent("confirm");
    } else {
      await signIn(email, password);
    }
  });

  if (sent) {
    return (
      <div className="auth-card">
        <span className="pin-icon" aria-hidden="true">
          <MailCheck size={30} />
        </span>
        <h1 className="pin-title">Check your email</h1>
        <p className="pin-sub">
          {sent === "confirm"
            ? `We sent a link to ${email}. Open it on this device to finish creating your account.`
            : `If there's an account for ${email}, a link to choose a new password is on its way.`}
        </p>
        <button className="link-btn" onClick={() => setSent(null)}>
          Back
        </button>
      </div>
    );
  }

  const title = mode === "up" ? "Create your account" : mode === "reset" ? "Reset your password" : "Welcome back!";

  return (
    <form className="auth-card auth-card--signin" onSubmit={submit}>
      <img className="auth-logo auth-logo--clinic" src="/clinic-192x192.png" alt="AirGrip Clinic" />
      <h1 className="auth-title">{title}</h1>
      <p className="auth-switch">
        {mode === "in" ? (
          <>
            New to AirGrip?{" "}
            <button type="button" className="link-btn link-btn--inline auth-link" onClick={() => switchTo("up")}>
              Create an account
            </button>
          </>
        ) : mode === "up" ? (
          <>
            Already have an account?{" "}
            <button type="button" className="link-btn link-btn--inline auth-link" onClick={() => switchTo("in")}>
              Sign in
            </button>
          </>
        ) : (
          <>
            We'll email you a link to choose a new one.{" "}
            <button type="button" className="link-btn link-btn--inline auth-link" onClick={() => switchTo("in")}>
              Back to sign in
            </button>
          </>
        )}
      </p>

      <div className="auth-fields">
        {mode === "up" && (
          <QuietField id="auth-name" label="Your name" autoComplete="name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        )}
        <QuietField id="auth-email" label="Email address" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode !== "reset" && (
          <PasswordField
            id="auth-password"
            label={mode === "up" ? `Password (at least ${MIN_PASSWORD} characters)` : "Password"}
            required
            minLength={mode === "up" ? MIN_PASSWORD : undefined}
            autoComplete={mode === "up" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </div>

      {mode === "in" && (
        <div className="auth-row">
          <button type="button" className="link-btn auth-link" onClick={() => switchTo("reset")}>
            Forgot password?
          </button>
        </div>
      )}

      <p className="pin-error" role="alert">
        {error}
      </p>
      <button className="btn btn-primary auth-pill" disabled={busy}>
        {busy && <LoaderCircle size={18} className="spin" aria-hidden="true" />}
        {mode === "up" ? "Create account" : mode === "reset" ? "Send the link" : "Sign in"}
      </button>

      {(onLocalOnly || onSample) && mode === "in" && (
        <>
          <div className="auth-or" role="presentation">
            <span>OR</span>
          </div>
          <div className="auth-alts">
            {onSample && (
              <button type="button" className="link-btn auth-link" onClick={onSample}>
                Explore a sample caseload
              </button>
            )}
            {onLocalOnly && (
              <button type="button" className="link-btn auth-link" onClick={onLocalOnly}>
                Use without an account (PIN, this device only)
              </button>
            )}
          </div>
        </>
      )}
    </form>
  );
}

function NewPassword() {
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  const submit = run(async () => {
    if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
    await setNewPassword(password);
  });
  return (
    <form className="auth-card" onSubmit={submit}>
      <span className="pin-icon" aria-hidden="true">
        <KeyRound size={30} />
      </span>
      <h1 className="pin-title">Choose a new password</h1>
      <Field id="auth-new" label="New password" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <p className="pin-error" role="alert">
        {error}
      </p>
      <Submit busy={busy}>Save password</Submit>
    </form>
  );
}

// Signed in, but not part of a facility or clinic yet
function NoOrganization({ user }) {
  const [mode, setMode] = useState("create"); // create | join
  const [orgName, setOrgName] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState(user.user_metadata?.display_name ?? "");
  const { busy, error, setError, run } = useAction();

  const submit = run(async () => {
    if (mode === "create") await createOrganization(orgName, name);
    else await joinWithInvite(code, name);
  });

  return (
    <form className="auth-card" onSubmit={submit}>
      <span className="pin-icon" aria-hidden="true">
        {mode === "create" ? <Building2 size={30} /> : <Ticket size={30} />}
      </span>
      <h1 className="pin-title">{mode === "create" ? "Set up your facility" : "Join your team"}</h1>
      <p className="pin-sub">
        {mode === "create"
          ? "Your residents, devices and colleagues live here. You'll be its admin."
          : "Enter the 6-digit invite code your admin gave you."}
      </p>

      <div className="chip-row auth-tabs" role="tablist">
        <button type="button" role="tab" className="chip-btn" aria-pressed={mode === "create"} onClick={() => { setMode("create"); setError(""); }}>
          New facility
        </button>
        <button type="button" role="tab" className="chip-btn" aria-pressed={mode === "join"} onClick={() => { setMode("join"); setError(""); }}>
          I have an invite
        </button>
      </div>

      {mode === "create" ? (
        <Field id="org-name" label="Facility or clinic name" required minLength={2} maxLength={80} value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="e.g. Maple Grove Senior Living" />
      ) : (
        <Field id="org-code" label="Invite code" required inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
      )}
      <Field id="org-me" label="Your name, as colleagues see it" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Dr. Rivera" />

      <p className="pin-error" role="alert">
        {error}
      </p>
      <Submit busy={busy}>{mode === "create" ? "Create facility" : "Join"}</Submit>
      <p className="auth-fine">Signed in as {user.email}.</p>
      <button type="button" className="link-btn" onClick={signOut}>
        Sign out
      </button>
    </form>
  );
}

// Everything between opening the dashboard and seeing the caseload
export default function StaffGate({ onLocalOnly, onSample }) {
  const staff = useStaff();
  let content;
  if (!staff.ready) {
    content = (
      <div className="auth-card">
        <LoaderCircle size={32} className="spin" aria-label="Loading" />
      </div>
    );
  } else if (staff.recovering && staff.user) content = <NewPassword />;
  else if (!staff.user) content = <SignIn onLocalOnly={onLocalOnly} onSample={onSample} />;
  else if (staff.loadError)
    content = (
      <div className="auth-card">
        <p className="pin-error">{staff.loadError}</p>
        <button className="link-btn" onClick={signOut}>
          Sign out
        </button>
      </div>
    );
  else content = <NoOrganization user={staff.user} />;
  return (
    <div className="auth">
      <div className="auth-pane">{content}</div>
      <aside className="auth-art" aria-hidden="true">
        <div className="auth-art-pattern" />
        <p className="auth-art-quote">
          <strong>Every rep counts.</strong>
          <span>See range of motion, tremor and grip for each resident, from any device.</span>
        </p>
      </aside>
    </div>
  );
}
