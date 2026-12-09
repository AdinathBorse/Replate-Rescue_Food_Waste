import { useContext, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { StoreContext } from "../../Context/StoreContext";
import "./NGORegister.css";

const NGORegister = ({ setShowLogin }) => {
    const { url, setToken, setUserRole } = useContext(StoreContext);
    const navigate = useNavigate();
    const [data, setData] = useState({
        name: "",
        email: "",
        password: "",
        confirmPassword: "",
    });
    const [error, setError] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleChange = (event) => {
        setData((current) => ({ ...current, [event.target.name]: event.target.value }));
        setError("");
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (data.password !== data.confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        setIsSubmitting(true);
        setError("");
        try {
            const response = await axios.post(`${url}/api/user/ngo/register`, {
                name: data.name,
                email: data.email,
                password: data.password,
            });
            if (!response.data.success || response.data.role !== "ngo") {
                setError(response.data.message || "Could not submit the NGO application.");
                return;
            }

            setToken(response.data.token);
            setUserRole("ngo");
            localStorage.setItem("token", response.data.token);
            localStorage.setItem("userRole", "ngo");
            navigate("/ngo/status");
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Could not submit the NGO application.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <main className="ngo-auth-page">
            <section className="ngo-auth-card">
                <p className="ngo-auth-eyebrow">Replate community</p>
                <h1>Register your NGO</h1>
                <p className="ngo-auth-intro">
                    Create an account to submit your organization for Platform Admin verification.
                </p>
                <form onSubmit={handleSubmit} className="ngo-auth-form">
                    <label>
                        Name
                        <input
                            autoComplete="organization"
                            name="name"
                            onChange={handleChange}
                            value={data.name}
                            required
                        />
                    </label>
                    <label>
                        Email
                        <input
                            autoComplete="email"
                            name="email"
                            onChange={handleChange}
                            type="email"
                            value={data.email}
                            required
                        />
                    </label>
                    <label>
                        Password
                        <input
                            autoComplete="new-password"
                            name="password"
                            onChange={handleChange}
                            type="password"
                            value={data.password}
                            minLength={8}
                            required
                        />
                    </label>
                    <label>
                        Confirm password
                        <input
                            autoComplete="new-password"
                            name="confirmPassword"
                            onChange={handleChange}
                            type="password"
                            value={data.confirmPassword}
                            minLength={8}
                            required
                        />
                    </label>
                    {error && <p className="ngo-auth-error" role="alert">{error}</p>}
                    <button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? "Submitting..." : "Create NGO account"}
                    </button>
                </form>
                <p className="ngo-auth-login">
                    Already registered?{" "}
                    <button type="button" onClick={() => {
                        navigate("/");
                        setShowLogin(true);
                    }}>Sign in</button>
                </p>
                <Link className="ngo-auth-back" to="/">Back to Replate</Link>
            </section>
        </main>
    );
};

export default NGORegister;
