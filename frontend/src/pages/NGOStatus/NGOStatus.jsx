import { useContext, useEffect, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { StoreContext } from "../../Context/StoreContext";
import "./NGOStatus.css";

const NGOStatus = () => {
    const { url, token } = useContext(StoreContext);
    const [application, setApplication] = useState(null);
    const [error, setError] = useState("");
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        let isCurrent = true;
        const loadStatus = async () => {
            setIsLoading(true);
            setError("");
            try {
                const response = await axios.get(`${url}/api/user/ngo/status`, {
                    headers: { token },
                });
                if (isCurrent) {
                    setApplication(response.data.data);
                }
            } catch (requestError) {
                if (isCurrent) {
                    setError(requestError.response?.data?.message || "Could not load your application status.");
                }
            } finally {
                if (isCurrent) {
                    setIsLoading(false);
                }
            }
        };
        loadStatus();
        return () => {
            isCurrent = false;
        };
    }, [token, url]);

    const status = application?.status;

    return (
        <main className="ngo-status-page">
            <section className={`ngo-status-card ngo-status-${status || "loading"}`} aria-live="polite">
                <p className="ngo-status-eyebrow">NGO application</p>
                {isLoading ? (
                    <p className="ngo-status-message">Loading your application status...</p>
                ) : error ? (
                    <>
                        <h1>Unable to load status</h1>
                        <p className="ngo-status-message">{error}</p>
                    </>
                ) : status === "pending" ? (
                    <>
                        <span className="ngo-status-badge">Pending review</span>
                        <h1>Application awaiting review</h1>
                        <p className="ngo-status-message">
                            Your application is awaiting Platform Admin review. You can return here to check for updates.
                        </p>
                    </>
                ) : status === "approved" ? (
                    <>
                        <span className="ngo-status-badge">Approved</span>
                        <h1>NGO verification successful</h1>
                        <p className="ngo-status-message">
                            Your organization has been verified by Replate.
                        </p>
                    </>
                ) : status === "rejected" ? (
                    <>
                        <span className="ngo-status-badge">Needs attention</span>
                        <h1>Application not approved</h1>
                        <p className="ngo-status-message">
                            {application.rejectionReason || "The Platform Admin did not provide a reason."}
                        </p>
                        <p className="ngo-status-next-step">
                            Review the reason and contact Replate through its existing support channel for next steps.
                            Verification status can only be changed by a Platform Admin.
                        </p>
                    </>
                ) : (
                    <>
                        <h1>Status unavailable</h1>
                        <p className="ngo-status-message">Your application has an unrecognized status. Please contact Replate support.</p>
                    </>
                )}
                <Link className="ngo-status-home" to="/">Back to Replate</Link>
            </section>
        </main>
    );
};

export default NGOStatus;
