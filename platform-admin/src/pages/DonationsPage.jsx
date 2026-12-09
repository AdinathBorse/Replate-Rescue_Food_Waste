import { useCallback, useEffect, useState } from "react";
import DataTable from "../components/DataTable.jsx";
import Pagination from "../components/Pagination.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { getDonations, getErrorMessage } from "../services/api.js";

const donationStatuses = ["available", "reserved", "handed_over", "completed", "expired", "cancelled"];

const dateLabel = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};

const DonationsPage = ({ token }) => {
    const [rows, setRows] = useState([]);
    const [status, setStatus] = useState("");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState({ total: 0, totalPages: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadRows = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await getDonations(token, { page, limit: 20, status, search });
            if (!Array.isArray(response.data)) throw new Error("The donation monitoring response was invalid.");
            setRows(response.data);
            setPagination(response.pagination || { total: response.data.length, totalPages: 1 });
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not load donations."));
        } finally {
            setLoading(false);
        }
    }, [token, page, status, search]);

    useEffect(() => {
        loadRows();
    }, [loadRows]);

    const columns = [
        { key: "foodName", label: "Donation", render: (item) => <strong>{item.foodName}</strong> },
        { key: "restaurantId", label: "Restaurant", render: (item) => item.restaurantId?.name || "—" },
        { key: "claimedByNgoId", label: "Claiming NGO", render: (item) => item.claimedByNgoId?.name || "—" },
        { key: "quantity", label: "Quantity", render: (item) => `${item.quantity} ${item.unit || ""}`.trim() },
        { key: "createdAt", label: "Created", render: (item) => dateLabel(item.createdAt) },
        { key: "useBy", label: "Use by", render: (item) => dateLabel(item.useBy) },
        { key: "status", label: "Lifecycle", render: (item) => <StatusBadge status={item.status} /> },
    ];

    return (
        <div className="page-content">
            <header className="page-heading">
                <div><p className="eyebrow">PLATFORM OVERSIGHT</p><h1>Donation monitoring</h1><p>Read-only view of the donation lifecycle. Pickup addresses are not included.</p></div>
                <button className="button button-muted" type="button" disabled={loading} onClick={loadRows}>Refresh</button>
            </header>
            <div className="filter-toolbar">
                <label className="search-field">
                    <span className="visually-hidden">Search donation title</span>
                    <input onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search donation title" value={search} />
                </label>
                <label className="select-field">Lifecycle status
                    <select onChange={(event) => { setStatus(event.target.value); setPage(1); }} value={status}>
                        <option value="">All statuses</option>
                        {donationStatuses.map((item) => <option key={item} value={item}>{item.replace("_", " ")}</option>)}
                    </select>
                </label>
            </div>
            {error && <p className="notice-error" role="alert">{error}</p>}
            {loading ? <p className="state-panel" role="status">Loading donations…</p> : (
                <>
                    <DataTable columns={columns} rows={rows} emptyMessage="No donations match these filters." />
                    <Pagination page={page} totalPages={pagination.totalPages} onChange={setPage} disabled={loading} />
                </>
            )}
        </div>
    );
};

export default DonationsPage;
