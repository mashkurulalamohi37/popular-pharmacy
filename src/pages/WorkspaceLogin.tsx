import { Navigate } from "react-router-dom";

/** Legacy /login URL — use the sliding auth page at /auth. */
export default function WorkspaceLogin() {
  return <Navigate to="/auth" replace />;
}
