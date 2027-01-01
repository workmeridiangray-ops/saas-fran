import { pageTitle } from "@/lib/t";
import { SitePage } from "../SitePage";

export const generateMetadata = pageTitle("About us");
export default function About() { return <SitePage k="about" />; }
