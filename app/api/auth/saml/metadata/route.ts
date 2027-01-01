import { spMetadata } from "@/lib/auth/saml";
import { samlAcsUrl, samlEntityId } from "@/lib/auth/sso";

export const dynamic = "force-dynamic";
/** What an identity provider needs to know about this app. Nothing in it is secret. */
export const GET = () => new Response(spMetadata(samlEntityId(), samlAcsUrl()), { headers: { "content-type": "application/samlmetadata+xml; charset=utf-8", "content-disposition": 'attachment; filename="metadata.xml"' } });
