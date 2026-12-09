const Pagination = ({ page, totalPages, onChange, disabled = false }) => {
    const pageCount = Math.max(totalPages || 0, 1);
    return (
        <div className="pagination">
            <span>Page {page} of {pageCount}</span>
            <div>
                <button className="button button-muted" type="button" disabled={disabled || page <= 1} onClick={() => onChange(page - 1)}>
                    Previous
                </button>
                <button className="button button-muted" type="button" disabled={disabled || page >= pageCount} onClick={() => onChange(page + 1)}>
                    Next
                </button>
            </div>
        </div>
    );
};

export default Pagination;
