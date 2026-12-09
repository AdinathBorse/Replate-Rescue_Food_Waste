import { useCallback, useEffect, useState } from "react";
import { getDashboardStats, getErrorMessage } from "../services/api.js";

const MetricGroup = ({ title, metrics, icon }) => (
    <section className="metric-group">
        <header><span className="metric-icon">{icon}</span><h2>{title}</h2></header>
        <div className="metric-grid">
            {metrics.map((metric) => (
                <article className="metric-card" key={metric.label}>
                    <span>{metric.label}</span>
                    <strong>{metric.value ?? 0}</strong>
                </article>
            ))}
        </div>
    </section>
);

const OverviewPage = ({ token }) => {
    const [stats, setStats] = useState(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);

    const loadStats = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await getDashboardStats(token);
            setStats(response.data);
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not load platform statistics."));
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        loadStats();
    }, [loadStats]);

    return (
        <div className="page-content">
            <header className="page-heading">
                <div><p className="eyebrow">PLATFORM SNAPSHOT</p><h1>Overview</h1><p>Current registrations and donation activity across Replate.</p></div>
                <button className="button button-muted" type="button" onClick={loadStats} disabled={loading}>
                    {loading ? "Refreshing…" : "Refresh"}
                </button>
            </header>
            {loading && <p className="state-panel" role="status">Loading platform statistics…</p>}
            {!loading && error && <div className="state-panel state-error" role="alert"><p>{error}</p><button className="button button-muted" onClick={loadStats} type="button">Try again</button></div>}
            {!loading && !error && stats && (
                <div className="overview-groups">
                    <MetricGroup title="Restaurants" icon="01" metrics={[
                        { label: "Registered", value: stats.restaurants?.total },
                        { label: "Pending", value: stats.restaurants?.pending },
                        { label: "Approved", value: stats.restaurants?.approved },
                        { label: "Rejected", value: stats.restaurants?.rejected },
                    ]} />
                    <MetricGroup title="NGOs" icon="02" metrics={[
                        { label: "Registered", value: stats.ngos?.total },
                        { label: "Pending", value: stats.ngos?.pending },
                        { label: "Approved", value: stats.ngos?.approved },
                        { label: "Rejected", value: stats.ngos?.rejected },
                    ]} />
                    <MetricGroup title="Donations" icon="03" metrics={[
                        { label: "Total", value: stats.donations?.total },
                        { label: "Available", value: stats.donations?.available },
                        { label: "Reserved", value: stats.donations?.reserved },
                        { label: "Handed over", value: stats.donations?.handedOver },
                        { label: "Completed", value: stats.donations?.completed },
                        { label: "Expired / cancelled", value: stats.donations?.expiredOrCancelled },
                    ]} />
                </div>
            )}
        </div>
    );
};

export default OverviewPage;
