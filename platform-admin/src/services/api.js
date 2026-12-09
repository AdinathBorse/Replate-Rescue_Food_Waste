import axios from "axios";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || "http://localhost:4000",
});

const responseData = (response) => {
    if (!response.data?.success) {
        throw new Error(response.data?.message || "The server returned an unsuccessful response.");
    }
    return response.data;
};

const withToken = (token) => ({ headers: { token } });

export const getErrorMessage = (error, fallback) => (
    error.response?.data?.message || error.message || fallback
);

export const login = async (credentials) => responseData(
    await api.post("/api/user/login", credentials)
);

export const getDashboardStats = async (token) => responseData(
    await api.get("/api/admin/dashboard/stats", withToken(token))
);

export const getReviewList = async (kind, status, token) => {
    const path = kind === "restaurants" ? "/api/admin/restaurants" : "/api/admin/ngos";
    return responseData(await api.get(path, {
        ...withToken(token),
        params: { status },
    }));
};

export const getReviewDetails = async (kind, id, token) => {
    const path = kind === "restaurants"
        ? `/api/admin/restaurants/${encodeURIComponent(id)}`
        : `/api/admin/ngos/${encodeURIComponent(id)}`;
    return responseData(await api.get(path, withToken(token)));
};

export const reviewOrganization = async (kind, id, action, token, reason) => {
    const path = kind === "restaurants" ? "/api/admin/restaurants" : "/api/admin/ngos";
    const body = action === "reject" ? { reason } : {};
    return responseData(await api.patch(
        `${path}/${encodeURIComponent(id)}/${action}`,
        body,
        withToken(token)
    ));
};

export const getAccounts = async (token, filters) => responseData(
    await api.get("/api/admin/accounts", {
        ...withToken(token),
        params: filters,
    })
);

export const updateAccountStatus = async (id, status, token) => responseData(
    await api.patch(
        `/api/admin/accounts/${encodeURIComponent(id)}/status`,
        { status },
        withToken(token)
    )
);

export const getDonations = async (token, filters) => responseData(
    await api.get("/api/admin/donations", {
        ...withToken(token),
        params: filters,
    })
);
