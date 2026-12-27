import { FormEvent, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Button, Input, Panel } from "../design-system";
import { useSession } from "../session";

export function Login() {
  const nav = useNavigate();
  const { user, refresh } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);

  if (user) return <Navigate to="/market" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setErr(null);
    const resp = await fetch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ email, password }),
    });
    if (!resp.ok) {
      setErr("Sign in failed");
      return;
    }
    await refresh();
    nav("/market");
  }

  return (
    <div className="auth-page">
      <Panel>
        <h2>Sign in</h2>
        <form onSubmit={onSubmit} className="auth-form">
          <label className="field">
            Email
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field">
            Password
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {err ? <p className="error-text">{err}</p> : null}
          <Button type="submit">Sign in</Button>
          <p>
            No account? <Link to="/register">Register</Link>
          </p>
        </form>
      </Panel>
    </div>
  );
}