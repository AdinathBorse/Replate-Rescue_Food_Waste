import { useEffect, useState } from "react";
import Sidebar from "./components/Sidebar.jsx";
import AccountsPage from "./pages/AccountsPage.jsx";
import DonationsPage from "./pages/DonationsPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import OverviewPage from "./pages/OverviewPage.jsx";
import ReviewPage from "./pages/ReviewPage.jsx";
import { getDashboardStats, getErrorMessage } from "./services/api.js";

const pageTitles = {
    dashboard: "Overview",
    restaurants: "Restaurant management",
    ngos: "NGO management",
    accounts: "Account management",
    donations: "Donation monitoring",
};

const App = () => {
    const [token, setToken] = useState(() => localStorage.getItem("platformAdminToken") || "");
    const [authorization, setAuthorization] = useState(token ? "checking" : "signed-out");
    const [authError, setAuthError] = useState("");
    const [retryCount, setRetryCount] = useState(0);
    const [activePage, setActivePage] = useState("dashboard");
    const [sidebarOpen, setSidebarOpen] = useState(false);

    useEffect(() => {
        if (!token) {
            setAuthorization("signed-out");
            return undefined;
        }

        let current = true;
        setAuthorization("checking");
        getDashboardStats(token)
            .then(() => {
                if (current) {
                    setAuthorization("authorized");
                    setAuthError("");
                }
            })
            .catch((error) => {
                if (!current) return;
                const status = error.response?.status;
                if (status === 401 || status === 403) {
                    localStorage.removeItem("platformAdminToken");
                    setToken("");
                    setAuthError("This account is not authorized to access the Platform Admin dashboard.");
                    setAuthorization("signed-out");
                } else {
                    setAuthError(getErrorMessage(error, "Could not verify Platform Admin access."));
                    setAuthorization("error");
                }
            });
        return () => {
            current = false;
        };
    }, [token, retryCount]);

    const handleLogin = (newToken) => {
        localStorage.setItem("platformAdminToken", newToken);
        setAuthError("");
        setToken(newToken);
    };

    const handleLogout = () => {
        localStorage.removeItem("platformAdminToken");
        setToken("");
        setAuthorization("signed-out");
        setAuthError("");
        setActivePage("dashboard");
    };

    if (authorization === "signed-out") {
        return <LoginPage onLogin={handleLogin} message={authError} />;
    }
    if (authorization === "checking") {
        return <main className="full-page-state"><p role="status">Verifying Platform Admin access…</p></main>;
    }
    if (authorization === "error") {
        return (
            <main className="full-page-state">
                <section className="state-panel state-error" role="alert">
                    <h1>Dashboard unavailable</h1>
                    <p>{authError}</p>
                    <div className="dialog-actions">
                        <button className="button button-muted" type="button" onClick={handleLogout}>Sign out</button>
                        <button className="button button-primary" type="button" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
                    </div>
                </section>
            </main>
        );
    }

    const navigate = (page) => {
        setActivePage(page);
        setSidebarOpen(false);
    };

    return (
        <div className="platform-shell">
            <Sidebar
                activePage={activePage}
                onClose={() => setSidebarOpen(false)}
                onLogout={handleLogout}
                onNavigate={navigate}
                open={sidebarOpen}
            />
            <div className="platform-main">
                <header className="topbar">
                    <button className="mobile-menu-button" type="button" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}>☰</button>
                    <div><span className="topbar-label">REPLATE / ADMIN</span><strong>{pageTitles[activePage]}</strong></div>
                    <button className="topbar-signout" type="button" onClick={handleLogout}>Sign out</button>
                </header>
                {activePage === "dashboard" && <OverviewPage token={token} />}
                {activePage === "restaurants" && <ReviewPage key="restaurants" kind="restaurants" token={token} />}
                {activePage === "ngos" && <ReviewPage key="ngos" kind="ngos" token={token} />}
                {activePage === "accounts" && <AccountsPage token={token} />}
                {activePage === "donations" && <DonationsPage token={token} />}
            </div>
        </div>
    );
};

export default App;
