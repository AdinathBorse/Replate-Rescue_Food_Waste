import { useCallback, useEffect, useMemo, useState } from "react";
import ActionDialog from "../components/ActionDialog.jsx";
import DataTable from "../components/DataTable.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { getErrorMessage, getReviewDetails, getReviewList, reviewOrganization } from "../services/api.js";

const dateLabel = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
};

const personLabel = (value) => {
    if (!value) return "—";
    if (typeof value === "object") return value.name || value._id || "—";
    return String(value);
};

const DetailsDialog = ({ kind, item, onClose }) => {
    const isRestaurant = kind === "restaurants";
    const status = isRestaurant ? item.restaurantApprovalStatus : item.ngoVerificationStatus;
    const reason = isRestaurant ? item.restaurantRejectionReason : item.ngoRejectionReason;
    const reviewer = isRestaurant ? item.restaurantReviewedBy : item.ngoReviewedBy;
    const reviewedAt = isRestaurant ? item.restaurantReviewedAt : item.ngoReviewedAt;

    return (
        <div className="dialog-backdrop" role="presentation">
            <section className="action-dialog detail-dialog" role="dialog" aria-modal="true" aria-labelledby="detail-title">
                <div className="dialog-heading">
                    <div><p className="eyebrow">{isRestaurant ? "RESTAURANT" : "NGO"} DETAILS</p><h2 id="detail-title">{item.name}</h2></div>
                    <button className="icon-button" type="button" aria-label="Close details" onClick={onClose}>×</button>
                </div>
                <dl className="detail-list">
                    <div><dt>Email</dt><dd>{item.email || "—"}</dd></div>
                    <div><dt>Approval</dt><dd><StatusBadge status={status || "pending"} /></dd></div>
                    <div><dt>Account</dt><dd><StatusBadge status={item.accountStatus || "active"} /></dd></div>
                    <div><dt>Submitted</dt><dd>{dateLabel(item.createdAt)}</dd></div>
                    <div><dt>Reviewed by</dt><dd>{personLabel(reviewer)}</dd></div>
                    <div><dt>Reviewed date</dt><dd>{dateLabel(reviewedAt)}</dd></div>
                    {reason && <div className="detail-wide"><dt>Rejection reason</dt><dd>{reason}</dd></div>}
                </dl>
                <div className="dialog-actions"><button className="button button-muted" type="button" onClick={onClose}>Close</button></div>
            </section>
        </div>
    );
};

const ReviewPage = ({ kind, token }) => {
    const isRestaurant = kind === "restaurants";
    const title = isRestaurant ? "Restaurant management" : "NGO management";
    const statusField = isRestaurant ? "restaurantApprovalStatus" : "ngoVerificationStatus";
    const reasonField = isRestaurant ? "restaurantRejectionReason" : "ngoRejectionReason";
    const [status, setStatus] = useState("pending");
    const [search, setSearch] = useState("");
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [dialog, setDialog] = useState(null);
    const [selected, setSelected] = useState(null);
    const [busy, setBusy] = useState(false);

    const loadRows = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await getReviewList(kind, status, token);
            if (!Array.isArray(response.data)) throw new Error("The organization list response was invalid.");
            setRows(response.data);
        } catch (requestError) {
            setError(getErrorMessage(requestError, `Could not load ${title.toLowerCase()}.`));
        } finally {
            setLoading(false);
        }
    }, [kind, status, token, title]);

    useEffect(() => {
        loadRows();
    }, [loadRows]);

    const visibleRows = useMemo(() => {
        const needle = search.trim().toLowerCase();
        if (!needle) return rows;
        return rows.filter((item) => `${item.name || ""} ${item.email || ""}`.toLowerCase().includes(needle));
    }, [rows, search]);

    const showDetails = async (item) => {
        setError("");
        try {
            const response = await getReviewDetails(kind, item._id, token);
            setSelected(response.data);
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not load organization details."));
        }
    };

    const submitAction = async (reason = "") => {
        if (!dialog) return;
        setBusy(true);
        setError("");
        setNotice("");
        try {
            await reviewOrganization(kind, dialog.item._id, dialog.action, token, reason);
            setNotice(`${dialog.item.name} ${dialog.action === "approve" ? "approved" : "rejected"}.`);
            setDialog(null);
            setSelected(null);
            await loadRows();
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not update the organization review."));
        } finally {
            setBusy(false);
        }
    };

    const columns = [
        { key: "name", label: "Organization", render: (item) => <strong>{item.name || "Unnamed"}</strong> },
        { key: "email", label: "Email" },
        { key: statusField, label: "Review status", render: (item) => <StatusBadge status={item[statusField] || "pending"} /> },
        { key: "accountStatus", label: "Account", render: (item) => <StatusBadge status={item.accountStatus || "active"} /> },
        { key: "createdAt", label: "Submitted", render: (item) => dateLabel(item.createdAt) },
        {
            key: "actions",
            label: "Actions",
            render: (item) => (
                <div className="row-actions">
                    <button className="text-button" type="button" onClick={() => showDetails(item)}>View</button>
                    {(item[statusField] || "pending") === "pending" && (
                        <>
                            <button className="text-button text-positive" type="button" onClick={() => setDialog({ item, action: "approve" })}>Approve</button>
                            <button className="text-button text-danger" type="button" onClick={() => setDialog({ item, action: "reject" })}>Reject</button>
                        </>
                    )}
                </div>
            ),
        },
    ];

    return (
        <div className="page-content">
            <header className="page-heading">
                <div><p className="eyebrow">REGISTRATION REVIEW</p><h1>{title}</h1><p>Search, review applications, and record decisions.</p></div>
                <button className="button button-muted" type="button" disabled={loading} onClick={loadRows}>Refresh</button>
            </header>
            <div className="list-toolbar">
                <div className="status-tabs" role="tablist" aria-label={`${isRestaurant ? "Restaurant" : "NGO"} status`}>
                    {["pending", "approved", "rejected"].map((item) => (
                        <button
                            key={item}
                            aria-selected={status === item}
                            className={status === item ? "status-tab status-tab-active" : "status-tab"}
                            role="tab"
                            type="button"
                            onClick={() => { setStatus(item); setNotice(""); }}
                        >
                            {item.charAt(0).toUpperCase() + item.slice(1)}
                        </button>
                    ))}
                </div>
                <label className="search-field">
                    <span className="visually-hidden">Search name or email</span>
                    <input onChange={(event) => setSearch(event.target.value)} placeholder="Search name or email" value={search} />
                </label>
            </div>
            {notice && <p className="notice-success" role="status">{notice}</p>}
            {error && <p className="notice-error" role="alert">{error}</p>}
            {loading ? <p className="state-panel" role="status">Loading {title.toLowerCase()}…</p> : (
                <DataTable columns={columns} rows={visibleRows} emptyMessage={`No ${status} applications found.`} />
            )}
            {selected && <DetailsDialog kind={kind} item={selected} onClose={() => setSelected(null)} />}
            {dialog && (
                <ActionDialog
                    busy={busy}
                    description={dialog.action === "approve"
                        ? `Approve ${dialog.item.name}'s ${isRestaurant ? "restaurant" : "NGO"} application?`
                        : `Reject ${dialog.item.name}'s application. A reason is required.`}
                    needsReason={dialog.action === "reject"}
                    onCancel={() => setDialog(null)}
                    onConfirm={submitAction}
                    title={dialog.action === "approve" ? "Approve application" : "Reject application"}
                />
            )}
        </div>
    );
};

export default ReviewPage;
