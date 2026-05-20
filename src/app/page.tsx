import { redirect } from "next/navigation";

export default function HomePage() {
  // Automatically route root access to the protected app portal
  redirect("/app/dashboard");
}
