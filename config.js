/*
  Public site configuration. This is the one file to edit when the client supplies real details.
  Used by: every public page, through site.js.

  HOW TO LOAD
  Load this file in the <head> before site.js on every public page:
    <script src="config.js"></script>
    <script src="site.js"></script>

  RULES
  - Everything here is visible to any visitor who opens the page source. Put public information only.
  - Never put passwords, API tokens, WhatsApp Business credentials or any other secret in this file.
    Those belong in the server's private environment settings, never in browser code or committed source.
  - Every value starts empty on purpose. An empty value hides the related element on the public page.
    Do not fill a value with sample text. Do not launch with a required value left empty.
  - No emoji and no em dashes in any text value.
*/
window.REALTY_CONFIG = {

  /* ---- Business identity ---------------------------------------------------------------------- */

  /* Shown in the page titles and the footer. Example format: "Business Name" */
  businessName: "Radhe Urban Realty",
  brandTagline: "Your Trusted Property Associate & Consultant",

  /* Public web address of the approved logo. Shown in the footer when businessName is set. */
  logoUrl: "assets/radhe-urban-realty-logo.png",

  /* Final public address of the site, for example "https://www.example.com". Used for sharing links later. */
  siteUrl: "",

  /* Optional public URL for the approved favicon. The bundled neutral favicon is used when empty. */
  faviconUrl: "assets/radhe-urban-realty-logo.png",


  /* ---- Homepage hero photograph --------------------------------------------------------------- */
  /* Use a genuine client photograph or a properly licensed one. Never an AI-generated property image. */

  /* Web address of the image. Leave empty to keep the plain sky background. */
  heroImageUrl: "",

  /* Short description of what the photo shows, for screen readers. Required whenever heroImageUrl is set. */
  heroImageAlt: "",


  /* ---- Contact (public) ----------------------------------------------------------------------- */

  /* Public contact person shown near the contact links. */
  contactName: "Alok Choudhary (Radhe)",

  /* Number visitors call. Include the country code, for example "+91 ..." */
  phone: "+91 9993592316",

  /* WhatsApp number visitors message. Include the country code. Digits are used to build the chat link. */
  whatsapp: "+91 9993592316",


  /* ---- Legal details for the Privacy Policy and Terms and Conditions pages ---------------------- */
  /* Supplied by the client and shown on the Privacy Policy and Terms pages. */

  legal: {
    /* Registered name of the business or person who runs the site */
    legalName: "",
    /* Full registered address */
    registeredAddress: "",
    /* Email address for privacy and legal questions */
    contactEmail: "",
    /* Data retention period and deletion process */
    retentionPeriod: "",
    /* Website hosting provider */
    hostingProvider: ""
  },


  /* Listings live in the private server database and are managed from /admin. */
};
