export default function Loading() {
  return (
    <div className="page" aria-busy="true">
      <div className="page-head">
        <h1>Record</h1>
        <span className="muted" role="status">
          Reading the chain
        </span>
      </div>
      <div className="stats">
        {[0, 1, 2, 3].map((i) => (
          <div key={i}>
            <i className="skel" style={{ width: 96, height: 14 }} />
            <i className="skel" style={{ width: 96, height: 28, marginTop: 12 }} />
            <i className="skel" style={{ width: 140, height: 12, marginTop: 10 }} />
          </div>
        ))}
      </div>
      <div className="panel">
        <i className="skel" style={{ width: 160, height: 16 }} />
        <div className="chart-box skel-box" />
      </div>
    </div>
  );
}
