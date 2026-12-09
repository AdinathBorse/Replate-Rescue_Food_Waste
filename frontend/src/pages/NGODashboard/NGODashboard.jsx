import { useCallback, useContext, useEffect, useState } from "react";
import axios from "axios";
import { Link, Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { StoreContext } from "../../Context/StoreContext";
import "./NGODashboard.css";

const donationStatusLabels = {
    available: "Available",
    reserved: "Claimed",
    handed_over: "Handed over",
    completed: "Completed",
    expired: "Expired",
    cancelled: "Cancelled",
    pending: "Pending review",
    approved: "Approved",
    rejected: "Rejected",
};

const getErrorMessage = (error, fallback) => (
    error.response?.data?.message || error.message || fallback
);

const formatDate = (value) => {
    if (!value) return "Not provided";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Not provided" : date.toLocaleString();
};

const isExpired = (donation) => (
    donation.status === "expired"
    || (
        ["available", "reserved"].includes(donation.status)
        && (
            (donation.useBy && new Date(donation.useBy).getTime() <= Date.now())
            || (donation.pickupEnd && new Date(donation.pickupEnd).getTime() <= Date.now())
        )
    )
);

const imageSource = (image, url) => {
    if (typeof image !== "string" || !image.trim()) return "";
    if (/^https?:\/\//i.test(image)) return image;
    if (image.startsWith("/")) return `${url}${image}`;
    return "";
};

const StatusBadge = ({ status, unavailable = false }) => {
    const displayStatus = unavailable ? "expired" : status;
    return (
        <span className={`ngo-status-badge ngo-status-badge-${displayStatus || "unknown"}`}>
            {unavailable ? "Unavailable" : donationStatusLabels[status] || status || "Unknown"}
        </span>
    );
};

const DonationCard = ({ donation, url }) => {
    const unavailable = isExpired(donation) || donation.status !== "available";
    const image = imageSource(donation.image, url);

    return (
        <article className="ngo-donation-card">
            {image && <img className="ngo-donation-image" src={image} alt={donation.foodName || "Donated food"} />}
            <div className="ngo-donation-card-content">
                <div className="ngo-donation-card-heading">
                    <div>
                        <p className="ngo-card-eyebrow">{donation.category || "Food donation"}</p>
                        <h2>{donation.foodName}</h2>
                    </div>
                    <StatusBadge status={donation.status} unavailable={unavailable} />
                </div>
                <p className="ngo-donation-description">{donation.description || "No description provided."}</p>
                <dl className="ngo-facts-grid">
                    <div><dt>Quantity</dt><dd>{donation.quantity} {donation.unit}</dd></div>
                    <div><dt>Dietary type</dt><dd>{donation.dietaryType || "Not specified"}</dd></div>
                    <div><dt>Prepared</dt><dd>{formatDate(donation.preparedAt)}</dd></div>
                    <div><dt>Use by</dt><dd>{formatDate(donation.useBy)}</dd></div>
                </dl>
                <p className="ngo-card-note">Pickup area and full address are shown only when authorized.</p>
                <Link className="ngo-primary-link" to={`/ngo/donations/${donation._id}`}>
                    View details <span aria-hidden="true">→</span>
                </Link>
            </div>
        </article>
    );
};

const VerificationMessage = ({ status, rejectionReason }) => (
    <main className="ngo-verification-page">
        <section className={`ngo-verification-panel ngo-verification-${status}`}>
            <p className="ngo-dashboard-eyebrow">NGO verification</p>
            <StatusBadge status={status} />
            {status === "pending" ? (
                <>
                    <h1>Application awaiting review</h1>
                    <p>Your organization must be approved before browsing or claiming donations.</p>
                </>
            ) : status === "rejected" ? (
                <>
                    <h1>Donation access is unavailable</h1>
                    <p>{rejectionReason || "The Platform Admin did not provide a rejection reason."}</p>
                    <p>Contact Replate through its existing support channel if you need help.</p>
                </>
            ) : (
                <>
                    <h1>NGO access is unavailable</h1>
                    <p>Your verification status could not be confirmed. Please contact Replate support.</p>
                </>
            )}
            <Link to="/ngo/status">View verification status</Link>
        </section>
    </main>
);

const PortalOverview = ({ refreshVersion }) => {
    const { url, token } = useContext(StoreContext);
    const [counts, setCounts] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        let current = true;
        const loadCounts = async () => {
            setError("");
            try {
                const [availableResponse, claimsResponse] = await Promise.all([
                    axios.get(`${url}/api/donations/available?limit=1`, { headers: { token } }),
                    axios.get(`${url}/api/donations/ngo/my-claims`, { headers: { token } }),
                ]);
                if (!availableResponse.data.success || !claimsResponse.data.success
                    || !Array.isArray(claimsResponse.data.data)) {
                    throw new Error("The donation summary response was invalid.");
                }
                if (current) {
                    setCounts({
                        available: availableResponse.data.pagination?.total ?? availableResponse.data.data?.length ?? 0,
                        claimed: claimsResponse.data.data.length,
                    });
                }
            } catch (requestError) {
                if (current) setError(getErrorMessage(requestError, "Could not load your dashboard summary."));
            }
        };
        loadCounts();
        return () => {
            current = false;
        };
    }, [url, token, refreshVersion]);

    return (
        <section className="ngo-dashboard-content">
            <header className="ngo-page-heading">
                <p className="ngo-dashboard-eyebrow">Your dashboard</p>
                <h1>Welcome to your donation portal</h1>
                <p>Find available food donations and keep track of the food your organization has claimed.</p>
            </header>
            {error && <p className="ngo-inline-error" role="alert">{error}</p>}
            <div className="ngo-summary-grid">
                <Link className="ngo-summary-card" to="/ngo/donations">
                    <span>Available donations</span>
                    <strong>{counts ? counts.available : "—"}</strong>
                    <span>Browse food ready for pickup</span>
                </Link>
                <Link className="ngo-summary-card" to="/ngo/claims">
                    <span>My claimed donations</span>
                    <strong>{counts ? counts.claimed : "—"}</strong>
                    <span>Track pickup and receipt</span>
                </Link>
            </div>
            <Link className="ngo-primary-link" to="/ngo/donations">Browse available donations</Link>
        </section>
    );
};

const AvailableDonations = ({ refreshVersion }) => {
    const { url, token } = useContext(StoreContext);
    const [donations, setDonations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadDonations = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await axios.get(`${url}/api/donations/available`, { headers: { token } });
            if (!response.data.success || !Array.isArray(response.data.data)) {
                throw new Error(response.data.message || "The donation list response was invalid.");
            }
            setDonations(response.data.data);
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not load available donations."));
        } finally {
            setLoading(false);
        }
    }, [url, token]);

    useEffect(() => {
        loadDonations();
    }, [loadDonations, refreshVersion]);

    return (
        <section className="ngo-dashboard-content">
            <header className="ngo-page-heading ngo-page-heading-actions">
                <div>
                    <p className="ngo-dashboard-eyebrow">Replate community</p>
                    <h1>Available donations</h1>
                    <p>Browse food available for your organization. Full pickup addresses remain private until claimed.</p>
                </div>
                <button className="ngo-secondary-button" type="button" onClick={loadDonations} disabled={loading}>
                    {loading ? "Refreshing…" : "Refresh"}
                </button>
            </header>
            {loading && <p className="ngo-state-message" role="status">Loading available donations…</p>}
            {!loading && error && (
                <div className="ngo-error-panel" role="alert">
                    <p>{error}</p>
                    <button className="ngo-secondary-button" type="button" onClick={loadDonations}>Try again</button>
                </div>
            )}
            {!loading && !error && donations.length === 0 && (
                <div className="ngo-empty-panel">
                    <h2>No available donations right now</h2>
                    <p>Check back later or refresh to see new food donations.</p>
                </div>
            )}
            {!loading && !error && donations.length > 0 && (
                <div className="ngo-donation-grid">
                    {donations.map((donation) => <DonationCard key={donation._id} donation={donation} url={url} />)}
                </div>
            )}
        </section>
    );
};

const ClaimedDonations = ({ refreshVersion, onDonationChanged }) => {
    const { url, token } = useContext(StoreContext);
    const [donations, setDonations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionId, setActionId] = useState("");
    const [message, setMessage] = useState("");

    const loadClaims = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await axios.get(`${url}/api/donations/ngo/my-claims`, { headers: { token } });
            if (!response.data.success || !Array.isArray(response.data.data)) {
                throw new Error(response.data.message || "The claimed donation response was invalid.");
            }
            setDonations(response.data.data);
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not load your claimed donations."));
        } finally {
            setLoading(false);
        }
    }, [url, token]);

    useEffect(() => {
        loadClaims();
    }, [loadClaims, refreshVersion]);

    const confirmReceipt = async (donation) => {
        if (!window.confirm(`Confirm that your organization received "${donation.foodName}"?`)) return;
        setActionId(donation._id);
        setError("");
        setMessage("");
        try {
            const response = await axios.patch(
                `${url}/api/donations/${encodeURIComponent(donation._id)}/received`,
                {},
                { headers: { token } }
            );
            if (!response.data.success) {
                throw new Error(response.data.message || "Could not confirm receipt.");
            }
            setMessage("Receipt confirmed.");
            onDonationChanged();
            await loadClaims();
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not confirm receipt."));
        } finally {
            setActionId("");
        }
    };

    return (
        <section className="ngo-dashboard-content">
            <header className="ngo-page-heading ngo-page-heading-actions">
                <div>
                    <p className="ngo-dashboard-eyebrow">Your organization</p>
                    <h1>My claimed donations</h1>
                    <p>Track claimed donations, pickup information, and receipt confirmation.</p>
                </div>
                <button className="ngo-secondary-button" type="button" onClick={loadClaims} disabled={loading}>
                    {loading ? "Refreshing…" : "Refresh"}
                </button>
            </header>
            {message && <p className="ngo-success-message" role="status">{message}</p>}
            {loading && <p className="ngo-state-message" role="status">Loading your claims…</p>}
            {!loading && error && (
                <div className="ngo-error-panel" role="alert">
                    <p>{error}</p>
                    <button className="ngo-secondary-button" type="button" onClick={loadClaims}>Try again</button>
                </div>
            )}
            {!loading && !error && donations.length === 0 && (
                <div className="ngo-empty-panel">
                    <h2>No claimed donations yet</h2>
                    <p>Donations your organization claims will appear here.</p>
                    <Link className="ngo-primary-link" to="/ngo/donations">Browse donations</Link>
                </div>
            )}
            {!loading && !error && donations.length > 0 && (
                <div className="ngo-claims-list">
                    {donations.map((donation) => (
                        <article className="ngo-claim-card" key={donation._id}>
                            <div className="ngo-claim-heading">
                                <div>
                                    <p className="ngo-card-eyebrow">{donation.category || "Food donation"}</p>
                                    <h2>{donation.foodName}</h2>
                                    <p>{donation.restaurantId?.name || "Restaurant"}</p>
                                </div>
                                <StatusBadge status={donation.status} unavailable={isExpired(donation)} />
                            </div>
                            <dl className="ngo-facts-grid">
                                <div><dt>Quantity</dt><dd>{donation.quantity} {donation.unit}</dd></div>
                                <div><dt>Claimed</dt><dd>{formatDate(donation.claimedAt)}</dd></div>
                                <div><dt>Use by</dt><dd>{formatDate(donation.useBy)}</dd></div>
                                <div><dt>Pickup</dt><dd>{formatDate(donation.pickupStart)} – {formatDate(donation.pickupEnd)}</dd></div>
                                <div className="ngo-address-fact"><dt>Pickup address</dt><dd>{donation.pickupAddress || "Not available"}</dd></div>
                            </dl>
                            <div className="ngo-claim-actions">
                                <Link className="ngo-secondary-link" to={`/ngo/donations/${donation._id}`}>View details</Link>
                                {donation.status === "handed_over" && (
                                    <button
                                        className="ngo-primary-button"
                                        type="button"
                                        disabled={Boolean(actionId)}
                                        onClick={() => confirmReceipt(donation)}
                                    >
                                        {actionId === donation._id ? "Confirming…" : "Confirm received"}
                                    </button>
                                )}
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </section>
    );
};

const DonationDetails = ({ onDonationChanged }) => {
    const { id } = useParams();
    const { url, token } = useContext(StoreContext);
    const [donation, setDonation] = useState(null);
    const [loading, setLoading] = useState(true);
    const [action, setAction] = useState("");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const loadDetails = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await axios.get(`${url}/api/donations/${encodeURIComponent(id)}`, {
                headers: { token },
            });
            if (!response.data.success || !response.data.data) {
                throw new Error(response.data.message || "Could not load donation details.");
            }
            setDonation(response.data.data);
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not load donation details."));
        } finally {
            setLoading(false);
        }
    }, [url, token, id]);

    useEffect(() => {
        loadDetails();
    }, [loadDetails]);

    const claimDonation = async () => {
        if (!window.confirm(`Claim "${donation.foodName}" for your organization?`)) return;
        setAction("claim");
        setError("");
        setMessage("");
        try {
            const response = await axios.post(
                `${url}/api/donations/${encodeURIComponent(id)}/claim`,
                {},
                { headers: { token } }
            );
            if (!response.data.success) {
                throw new Error(response.data.message || "Could not claim this donation.");
            }
            setMessage("Donation claimed successfully. Pickup details are now available to your organization.");
            onDonationChanged();
            await loadDetails();
        } catch (requestError) {
            const statusCode = requestError.response?.status;
            const messageText = statusCode === 409
                ? "This donation is no longer available. It may have been claimed, expired, or cancelled."
                : statusCode === 401
                    ? "Your session is no longer authorized. Please sign in again."
                    : getErrorMessage(requestError, "Could not claim this donation.");
            setError(messageText);
        } finally {
            setAction("");
        }
    };

    const confirmReceipt = async () => {
        if (!window.confirm(`Confirm that your organization received "${donation.foodName}"?`)) return;
        setAction("receipt");
        setError("");
        setMessage("");
        try {
            const response = await axios.patch(
                `${url}/api/donations/${encodeURIComponent(id)}/received`,
                {},
                { headers: { token } }
            );
            if (!response.data.success) {
                throw new Error(response.data.message || "Could not confirm receipt.");
            }
            setMessage("Receipt confirmed.");
            onDonationChanged();
            await loadDetails();
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not confirm receipt."));
        } finally {
            setAction("");
        }
    };

    if (loading) return <section className="ngo-dashboard-content"><p className="ngo-state-message" role="status">Loading donation details…</p></section>;
    if (!donation) {
        return (
            <section className="ngo-dashboard-content">
                <div className="ngo-error-panel" role="alert">
                    <p>{error || "Donation not found."}</p>
                    <button className="ngo-secondary-button" type="button" onClick={loadDetails}>Try again</button>
                </div>
                <Link className="ngo-secondary-link" to="/ngo/donations">Back to donations</Link>
            </section>
        );
    }

    const unavailable = isExpired(donation);
    const canClaim = donation.status === "available" && !unavailable;
    const canConfirmReceipt = donation.status === "handed_over" && Boolean(donation.claimedByNgoId);
    const image = imageSource(donation.image, url);

    return (
        <section className="ngo-dashboard-content">
            <Link className="ngo-secondary-link ngo-back-link" to="/ngo/donations">← Available donations</Link>
            <header className="ngo-page-heading ngo-detail-heading">
                <div>
                    <p className="ngo-dashboard-eyebrow">Donation details</p>
                    <h1>{donation.foodName}</h1>
                    {donation.restaurantId?.name && <p>Donated by {donation.restaurantId.name}</p>}
                </div>
                <StatusBadge status={donation.status} unavailable={unavailable} />
            </header>
            {error && <p className="ngo-inline-error" role="alert">{error}</p>}
            {message && <p className="ngo-success-message" role="status">{message}</p>}
            <div className="ngo-detail-grid">
                <article className="ngo-detail-card">
                    <h2>Food information</h2>
                    {image && <img className="ngo-detail-image" src={image} alt={donation.foodName || "Donated food"} />}
                    <dl className="ngo-detail-facts">
                        <div><dt>Description</dt><dd>{donation.description || "Not provided"}</dd></div>
                        <div><dt>Category</dt><dd>{donation.category || "Not specified"}</dd></div>
                        <div><dt>Quantity</dt><dd>{donation.quantity} {donation.unit}</dd></div>
                        <div><dt>Dietary type</dt><dd>{donation.dietaryType || "Not specified"}</dd></div>
                        <div><dt>Allergens</dt><dd>{donation.allergens?.length ? donation.allergens.join(", ") : "None listed"}</dd></div>
                        <div><dt>Prepared at</dt><dd>{formatDate(donation.preparedAt)}</dd></div>
                        <div><dt>Use by</dt><dd>{formatDate(donation.useBy)}</dd></div>
                        <div><dt>Storage instructions</dt><dd>{donation.storageInstructions || "Not provided"}</dd></div>
                    </dl>
                </article>
                <article className="ngo-detail-card">
                    <h2>Pickup information</h2>
                    <dl className="ngo-detail-facts">
                        <div><dt>Pickup start</dt><dd>{formatDate(donation.pickupStart)}</dd></div>
                        <div><dt>Pickup end</dt><dd>{formatDate(donation.pickupEnd)}</dd></div>
                        <div><dt>Pickup address</dt><dd>{donation.pickupAddress || "Address is available after this donation is claimed."}</dd></div>
                        {donation.claimedAt && <div><dt>Claimed</dt><dd>{formatDate(donation.claimedAt)}</dd></div>}
                        {donation.handedOverAt && <div><dt>Handed over</dt><dd>{formatDate(donation.handedOverAt)}</dd></div>}
                        {donation.completedAt && <div><dt>Receipt confirmed</dt><dd>{formatDate(donation.completedAt)}</dd></div>}
                    </dl>
                </article>
            </div>
            <div className="ngo-detail-actions">
                {canClaim && (
                    <button className="ngo-primary-button" type="button" disabled={Boolean(action)} onClick={claimDonation}>
                        {action === "claim" ? "Claiming…" : "Claim donation"}
                    </button>
                )}
                {canConfirmReceipt && (
                    <button className="ngo-primary-button" type="button" disabled={Boolean(action)} onClick={confirmReceipt}>
                        {action === "receipt" ? "Confirming…" : "Confirm received"}
                    </button>
                )}
                <button className="ngo-secondary-button" type="button" disabled={Boolean(action)} onClick={loadDetails}>
                    Refresh details
                </button>
            </div>
        </section>
    );
};

const NGODashboard = () => {
    const { url, token, setToken, setUserRole } = useContext(StoreContext);
    const navigate = useNavigate();
    const [verification, setVerification] = useState(null);
    const [verificationError, setVerificationError] = useState("");
    const [loading, setLoading] = useState(true);
    const [refreshVersion, setRefreshVersion] = useState(0);

    useEffect(() => {
        let current = true;
        const loadVerification = async () => {
            setLoading(true);
            setVerificationError("");
            try {
                const response = await axios.get(`${url}/api/user/ngo/status`, { headers: { token } });
                if (!response.data.success || !response.data.data) {
                    throw new Error(response.data.message || "Could not verify NGO access.");
                }
                if (current) setVerification(response.data.data);
            } catch (requestError) {
                if (current) setVerificationError(getErrorMessage(requestError, "Could not verify NGO access."));
            } finally {
                if (current) setLoading(false);
            }
        };
        loadVerification();
        return () => {
            current = false;
        };
    }, [url, token]);

    const logout = () => {
        localStorage.removeItem("token");
        localStorage.removeItem("userRole");
        setToken("");
        setUserRole("");
        navigate("/");
    };
    const markDonationChanged = () => setRefreshVersion((version) => version + 1);

    if (loading) {
        return <main className="ngo-verification-page"><p className="ngo-state-message" role="status">Checking NGO verification…</p></main>;
    }
    if (verificationError) {
        return (
            <main className="ngo-verification-page">
                <section className="ngo-verification-panel" role="alert">
                    <h1>NGO access could not be verified</h1>
                    <p>{verificationError}</p>
                    <Link to="/">Return to Replate</Link>
                </section>
            </main>
        );
    }
    if (verification?.status !== "approved") {
        return <VerificationMessage status={verification?.status} rejectionReason={verification?.rejectionReason} />;
    }

    return (
        <main className="ngo-dashboard-layout">
            <aside className="ngo-dashboard-sidebar" aria-label="NGO portal navigation">
                <p className="ngo-dashboard-brand">NGO Portal</p>
                <nav>
                    <Link to="/ngo">Dashboard</Link>
                    <Link to="/ngo/donations">Available donations</Link>
                    <Link to="/ngo/claims">My claimed donations</Link>
                    <Link to="/ngo/status">Verification status</Link>
                </nav>
                <button className="ngo-logout-button" type="button" onClick={logout}>Log out</button>
            </aside>
            <div className="ngo-dashboard-main">
                <Routes>
                    <Route index element={<PortalOverview refreshVersion={refreshVersion} />} />
                    <Route path="donations" element={<AvailableDonations refreshVersion={refreshVersion} />} />
                    <Route path="claims" element={<ClaimedDonations refreshVersion={refreshVersion} onDonationChanged={markDonationChanged} />} />
                    <Route path="donations/:id" element={<DonationDetails onDonationChanged={markDonationChanged} />} />
                    <Route path="*" element={<Navigate to="/ngo" replace />} />
                </Routes>
            </div>
        </main>
    );
};

export default NGODashboard;
