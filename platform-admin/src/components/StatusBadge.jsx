const labels = {
    pending: "Pending",
    approved: "Approved",
    rejected: "Rejected",
    active: "Active",
    suspended: "Suspended",
    blocked: "Blocked",
    available: "Available",
    reserved: "Reserved",
    handed_over: "Handed over",
    completed: "Completed",
    expired: "Expired",
    cancelled: "Cancelled",
};

const StatusBadge = ({ status }) => (
    <span className={`status-badge status-${status || "unknown"}`}>
        {labels[status] || status || "Unknown"}
    </span>
);

export default StatusBadge;
