import { useState } from "react";
import { getErrorMessage, login } from "../services/api.js";

const LoginPage = ({ onLogin, message }) => {
    const [credentials, setCredentials] = useState({ email: "", password: "" });
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
            const result = await login(credentials);
            if (result.role !== "admin" || !result.token) {
                setError("This sign-in is restricted to Platform Admin accounts.");
                return;
            }
            onLogin(result.token);
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not sign in."));
        } finally {
            setBusy(false);
        }
    };

    return (
        <main className="login-page">
            <section className="login-panel">
                <div className="login-brand">
                    <span><strong>Replate</strong><small>Platform Admin</small></span>
                </div>
                <p className="eyebrow">SECURE WORKSPACE</p>
                <h1>Administrator sign in</h1>
                <p className="login-description">Sign in with the Platform Admin account created by the secure backend CLI.</p>
                <form onSubmit={submit}>
                    <label className="form-field">
                        Email
                        <input
                            autoComplete="username"
                            onChange={(event) => setCredentials((current) => ({ ...current, email: event.target.value }))}
                            required
                            type="email"
                            value={credentials.email}
                        />
                    </label>
                    <label className="form-field">
                        Password
                        <input
                            autoComplete="current-password"
                            onChange={(event) => setCredentials((current) => ({ ...current, password: event.target.value }))}
                            required
                            type="password"
                            value={credentials.password}
                        />
                    </label>
                    {(error || message) && <p className="form-error" role="alert">{error || message}</p>}
                    <button className="button button-primary login-submit" disabled={busy} type="submit">
                        {busy ? "Signing in…" : "Sign in"}
                    </button>
                </form>
                <p className="login-footnote">Platform Admin accounts cannot be registered from this page.</p>
            </section>
        </main>
    );
};

export default LoginPage;
