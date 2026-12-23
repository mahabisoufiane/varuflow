/* Who runs Varuflow. Only the owner can fill this in. While it is null, the legal pages are shown as drafts and kept out of
   search engines; once it is filled in and `approved` is true, the note disappears and they are indexed. */
export interface Company { name: string; number: string; address: string; email: string; approved: boolean }
export const COMPANY: Company | null = null;
export const LEGAL_DATE = "2026-12-23";
