import { FormEvent, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Button, Input, Panel } from "../design-system";
import { useSession } from "../session";

export function Register() {
  const nav = useNavigate();
  const { user, refresh } = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);

  if (user) return <Navigate to="/market" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setErr(null);
    const resp = await fetch("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ email, password, name }),
    });
    if (!resp.ok) {
      setErr("Registration failed");
      return;
    }
    await refresh();
    nav("/market");
  }

  return (
    <div className="auth-page">
      <Panel>
        <h2>Create account</h2>
        <form onSubmit={onSubmit} className="auth-form">
          <label className="field">
            Name
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label className="field">
            Email
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field">
            Password
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
          </label>
          {err ? <p className="error-text">{err}</p> : null}
          <Button type="submit">Register</Button>
          <p>
            Have an account? <Link to="/login">Sign in</Link>
          </p>
        </form>
      </Panel>
    </div>
  );
}