import { useState } from "react";

const ActionDialog = ({ title, description, needsReason = false, busy = false, onCancel, onConfirm }) => {
    const [reason, setReason] = useState("");

    const submit = (event) => {
        event.preventDefault();
        if (needsReason && !reason.trim()) return;
        onConfirm(reason.trim());
    };

    return (
        <div className="dialog-backdrop" role="presentation">
            <form className="action-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="dialog-title">
                <h2 id="dialog-title">{title}</h2>
                <p>{description}</p>
                {needsReason && (
                    <label className="form-field">
                        Rejection reason
                        <textarea
                            autoFocus
                            maxLength={1000}
                            onChange={(event) => setReason(event.target.value)}
                            required
                            value={reason}
                        />
                    </label>
                )}
                <div className="dialog-actions">
                    <button className="button button-muted" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
                    <button className="button button-danger" type="submit" disabled={busy || (needsReason && !reason.trim())}>
                        {busy ? "Working…" : "Confirm"}
                    </button>
                </div>
            </form>
        </div>
    );
};

export default ActionDialog;
