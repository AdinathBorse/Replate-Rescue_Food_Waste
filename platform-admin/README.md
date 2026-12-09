# Replate Platform Admin

This is the separate React + Vite workspace for Platform Admin operations.

## Run locally

```powershell
npm install
npm run dev
```

The app uses `http://localhost:4000` for the backend by default. Set `VITE_API_URL` in the environment to use a different backend URL.

## Platform Admin accounts

Sign-in reuses `POST /api/user/login`. Platform Admin accounts are created only through the backend's protected local CLI workflow in `backend/scripts/createPlatformAdmin.js`; this app does not expose registration. After login, the dashboard verifies access using a Platform Admin-protected API. Backend authorization reads the current database role, active account status, and approval flag for every protected request.

## Dashboard APIs

- Existing restaurant review: `/api/admin/restaurants`
- Existing NGO review: `/api/admin/ngos`
- Platform overview: `/api/admin/dashboard/stats`
- Account management: `/api/admin/accounts`
- Donation monitoring: `/api/admin/donations`

Do not place backend secrets or Platform Admin credentials in this frontend workspace.
