import type { AppLocale } from "@/lib/links";
import { signupUrl } from "@/lib/links";

/** The one strong button on a screen: start using Varuflow. Leaves the site, so a plain link. */
export function StartButton({ locale, label, plan }: { locale: AppLocale; label: string; plan?: string }) {
  return <a className="button go" href={signupUrl(locale, plan)}>{label}</a>;
}
