import { Navigate } from "react-router-dom";

/** Organization registration lives on the Sign Up slide at /auth. */
export default function RegisterOrganization() {
  return <Navigate to="/auth" replace state={{ signup: "organization" }} />;
}
