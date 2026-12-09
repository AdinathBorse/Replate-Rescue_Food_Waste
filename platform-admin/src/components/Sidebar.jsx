const links = [
    { id: "dashboard", label: "Overview" },
    { id: "restaurants", label: "Restaurants" },
    { id: "ngos", label: "NGOs" },
    { id: "accounts", label: "Accounts" },
    { id: "donations", label: "Donations" },
];

const Sidebar = ({ activePage, onNavigate, onLogout, open, onClose }) => (
    <>
        {open && <button className="sidebar-backdrop" type="button" aria-label="Close navigation" onClick={onClose} />}
        <aside className={`platform-sidebar${open ? " platform-sidebar-open" : ""}`}>
            <div className="sidebar-brand">
                <span><strong>Replate</strong><small>Platform Admin</small></span>
            </div>
            <nav aria-label="Platform admin sections">
                <p className="sidebar-label">WORKSPACE</p>
                {links.map((link) => (
                    <button
                        key={link.id}
                        className={`sidebar-link${activePage === link.id ? " sidebar-link-active" : ""}`}
                        type="button"
                        onClick={() => onNavigate(link.id)}
                    >
                        {link.label}
                    </button>
                ))}
            </nav>
            <button className="sidebar-logout" type="button" onClick={onLogout}>
                Sign out
            </button>
        </aside>
    </>
);

export default Sidebar;
