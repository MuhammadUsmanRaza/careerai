import { Link } from "react-router-dom";

export default function Brand({ small = false, className = "" }) {
  return (
    <Link className={`brand ${className}`} to="/">
      <span className={`brand-logo ${small ? "sm" : ""}`}><i className="bi bi-stars" /></span>
      <span className="brand-mark">Career<em>AI</em></span>
    </Link>
  );
}
