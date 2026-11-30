import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function AdminShortcutPage() {
  redirect("/app?tab=admin");
}
