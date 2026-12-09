const DataTable = ({ columns, rows, rowKey = "_id", emptyMessage = "No records found." }) => (
    <div className="table-scroll">
        <table className="data-table">
            <thead>
                <tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr>
            </thead>
            <tbody>
                {rows.map((row) => (
                    <tr key={row[rowKey]}>
                        {columns.map((column) => (
                            <td key={column.key}>
                                {column.render ? column.render(row) : (row[column.key] ?? "—")}
                            </td>
                        ))}
                    </tr>
                ))}
                {rows.length === 0 && (
                    <tr><td className="table-empty" colSpan={columns.length}>{emptyMessage}</td></tr>
                )}
            </tbody>
        </table>
    </div>
);

export default DataTable;
