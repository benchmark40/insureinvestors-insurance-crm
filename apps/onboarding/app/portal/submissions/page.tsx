import { redirect } from "next/navigation";

/** The submissions list now lives on the customer dashboard (/portal). */
export default function PortalSubmissionsPage() {
  redirect("/portal");
}
