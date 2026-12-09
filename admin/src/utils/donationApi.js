export const getDonationErrorMessage = (error, fallback, onUnauthorized) => {
    if (error.response?.status === 401) {
        onUnauthorized?.();
        return "Your session has expired. Please log in again.";
    }

    return error.response?.data?.message || fallback;
};

export const formatDonationDate = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};

export const donationStatusLabels = {
    available: "Available",
    reserved: "Reserved",
    handed_over: "Handed Over",
    completed: "Completed",
    expired: "Expired",
    cancelled: "Cancelled",
};
