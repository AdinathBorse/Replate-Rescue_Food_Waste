import { useCallback, useEffect, useState } from "react";
import ActionDialog from "../components/ActionDialog.jsx";
import DataTable from "../components/DataTable.jsx";
import Pagination from "../components/Pagination.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { getAccounts, getErrorMessage, updateAccountStatus } from "../services/api.js";

const dateLabel = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};

const referenceLabel = (value) => (
    typeof value === "object" && value ? value.name || value._id || "—" : value || "—"
);

const AccountDetails = ({ account, onClose }) => (
    <div className="dialog-backdrop" role="presentation">
        <section className="action-dialog detail-dialog" role="dialog" aria-modal="true" aria-labelledby="account-detail-title">
            <div className="dialog-heading">
                <div><p className="eyebrow">ACCOUNT DETAILS</p><h2 id="account-detail-title">{account.name}</h2></div>
                <button className="icon-button" type="button" aria-label="Close account details" onClick={onClose}>×</button>
            </div>
            <dl className="detail-list">
                <div><dt>Email</dt><dd>{account.email}</dd></div>
                <div><dt>Role</dt><dd>{account.role}</dd></div>
                <div><dt>Account status</dt><dd><StatusBadge status={account.accountStatus || "active"} /></dd></div>
                <div><dt>Created</dt><dd>{dateLabel(account.createdAt)}</dd></div>
                <div><dt>Status changed by</dt><dd>{referenceLabel(account.accountStatusUpdatedBy)}</dd></div>
                <div><dt>Status changed</dt><dd>{dateLabel(account.accountStatusUpdatedAt)}</dd></div>
            </dl>
            <div className="dialog-actions"><button className="button button-muted" type="button" onClick={onClose}>Close</button></div>
        </section>
    </div>
);

const AccountsPage = ({ token }) => {
    const [accounts, setAccounts] = useState([]);
    const [role, setRole] = useState("");
    const [status, setStatus] = useState("");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState({ total: 0, totalPages: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [dialog, setDialog] = useState(null);
    const [selected, setSelected] = useState(null);
    const [busy, setBusy] = useState(false);

    const loadAccounts = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await getAccounts(token, { page, limit: 20, role, status, search });
            if (!Array.isArray(response.data)) throw new Error("The account list response was invalid.");
            setAccounts(response.data);
            setPagination(response.pagination || { total: response.data.length, totalPages: 1 });
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not load accounts."));
        } finally {
            setLoading(false);
        }
    }, [token, page, role, status, search]);

    useEffect(() => {
        loadAccounts();
    }, [loadAccounts]);

    const changeFilter = (setter) => (event) => {
        setter(event.target.value);
        setPage(1);
    };

    const submitStatus = async (newStatus) => {
        if (!dialog) return;
        setBusy(true);
        setError("");
        setNotice("");
        try {
            await updateAccountStatus(dialog.account._id, newStatus, token);
            setNotice(`${dialog.account.name}'s account is now ${newStatus}.`);
            setDialog(null);
            await loadAccounts();
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not update the account status."));
        } finally {
            setBusy(false);
        }
    };

    const columns = [
        { key: "name", label: "Account", render: (account) => <><strong>{account.name}</strong><small className="table-subtext">{account.email}</small></> },
        { key: "role", label: "Role", render: (account) => <span className="role-label">{account.role}</span> },
        { key: "accountStatus", label: "Status", render: (account) => <StatusBadge status={account.accountStatus || "active"} /> },
        { key: "createdAt", label: "Created", render: (account) => dateLabel(account.createdAt) },
        {
            key: "actions",
            label: "Actions",
            render: (account) => {
                const currentStatus = account.accountStatus || "active";
                return (
                    <div className="row-actions">
                        <button className="text-button" type="button" onClick={() => setSelected(account)}>View</button>
                        {currentStatus === "active" && (
                            <button className="text-button text-danger" type="button" onClick={() => setDialog({ account, status: "suspended" })}>Suspend</button>
                        )}
                        {currentStatus === "suspended" && (
                            <button className="text-button text-positive" type="button" onClick={() => setDialog({ account, status: "active" })}>Reactivate</button>
                        )}
                        {["active", "suspended"].includes(currentStatus) && (
                            <button className="text-button text-danger" type="button" onClick={() => setDialog({ account, status: "blocked" })}>Block</button>
                        )}
                    </div>
                );
            },
        },
    ];

    return (
        <div className="page-content">
            <header className="page-heading">
                <div><p className="eyebrow">ACCESS CONTROL</p><h1>Account management</h1><p>Search accounts and manage access without changing account roles.</p></div>
                <button className="button button-muted" type="button" disabled={loading} onClick={loadAccounts}>Refresh</button>
            </header>
            <div className="filter-toolbar">
                <label className="search-field">
                    <span className="visually-hidden">Search name or email</span>
                    <input onChange={changeFilter(setSearch)} placeholder="Search name or email" value={search} />
                </label>
                <label className="select-field">Role
                    <select onChange={changeFilter(setRole)} value={role}>
                        <option value="">All roles</option>
                        <option value="user">Customer</option>
                        <option value="restaurant">Restaurant</option>
                        <option value="ngo">NGO</option>
                        <option value="admin">Platform Admin</option>
                    </select>
                </label>
                <label className="select-field">Status
                    <select onChange={changeFilter(setStatus)} value={status}>
                        <option value="">All statuses</option>
                        <option value="active">Active</option>
                        <option value="suspended">Suspended</option>
                        <option value="blocked">Blocked</option>
                    </select>
                </label>
            </div>
            {notice && <p className="notice-success" role="status">{notice}</p>}
            {error && <p className="notice-error" role="alert">{error}</p>}
            {loading ? <p className="state-panel" role="status">Loading accounts…</p> : (
                <>
                    <DataTable columns={columns} rows={accounts} emptyMessage="No accounts match these filters." />
                    <Pagination page={page} totalPages={pagination.totalPages} onChange={setPage} disabled={loading} />
                </>
            )}
            {selected && <AccountDetails account={selected} onClose={() => setSelected(null)} />}
            {dialog && (
                <ActionDialog
                    busy={busy}
                    description={`Change ${dialog.account.name}'s account status to ${dialog.status}? This will take effect in backend authentication checks.`}
                    onCancel={() => setDialog(null)}
                    onConfirm={() => submitStatus(dialog.status)}
                    title={`${dialog.status[0].toUpperCase()}${dialog.status.slice(1)} account`}
                />
            )}
        </div>
    );
};

export default AccountsPage;
