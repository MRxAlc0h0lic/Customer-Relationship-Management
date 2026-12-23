import { redirect } from "next/navigation";

/** Tasks moved to /c/<company>/tasks; keep old links working. */
export default async function ActivitiesRedirect({ params }: { params: Promise<{ company: string }> }) {
  redirect(`/c/${(await params).company}/tasks`);
}
