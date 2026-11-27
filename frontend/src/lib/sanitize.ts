import DOMPurify from "dompurify";

export interface SanitizeEmailOptions {
  allowRemoteImages?: boolean;
}

const ALLOWED_TAGS = [
  "a",
  "b",
  "blockquote",
  "br",
  "code",
  "div",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "hr",
  "i",
  "img",
  "li",
  "ol",
  "p",
  "pre",
  "span",
  "strong",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
];

const ALLOWED_ATTR = [
  "alt",
  "class",
  "colspan",
  "href",
  "rel",
  "rowspan",
  "src",
  "target",
  "title",
];

const FORBID_TAGS = [
  "script",
  "style",
  "svg",
  "math",
  "iframe",
  "object",
  "embed",
  "form",
  "input",
  "button",
  "meta",
  "link",
];

const SAFE_URL_PROTOCOLS = new Set(["https:", "http:", "mailto:"]);

function sanitizeHref(raw: string): string | null {
  try {
    const parsed = new URL(raw, "https://local.invalid");
    if (SAFE_URL_PROTOCOLS.has(parsed.protocol)) {
      return raw;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Sanitize untrusted inbound email HTML using DOMPurify (XSS/SVG-safe),
 * neutralizes dangerous URIs, and blocks remote tracking images by default.
 */
export function sanitizeEmailHtml(
  rawHtml: string,
  options: Readonly<SanitizeEmailOptions> = {},
): { html: string; blockedRemoteImages: number } {
  const allowRemoteImages = Boolean(options.allowRemoteImages);
  const clean = DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    FORBID_TAGS,
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });

  if (typeof DOMParser === "undefined") {
    return { html: clean, blockedRemoteImages: 0 };
  }

  const doc = new DOMParser().parseFromString(clean, "text/html");
  let blockedRemoteImages = 0;

  for (const anchor of doc.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href") || "";
    const safeHref = sanitizeHref(href);
    if (!safeHref) {
      anchor.removeAttribute("href");
    } else {
      anchor.setAttribute("rel", "noopener noreferrer nofollow");
      anchor.setAttribute("target", "_blank");
    }
  }

  for (const img of doc.querySelectorAll("img")) {
    const src = (img.getAttribute("src") || "").trim();
    const isRemote =
      src.startsWith("http://") ||
      src.startsWith("https://") ||
      src.startsWith("//");
    if (isRemote && !allowRemoteImages) {
      blockedRemoteImages += 1;
      img.removeAttribute("src");
      img.setAttribute("data-blocked-remote-src", "true");
    } else {
      if (src.toLowerCase().startsWith("javascript:")) {
        img.removeAttribute("src");
      }
    }
  }

  return {
    html: doc.body.innerHTML,
    blockedRemoteImages,
  };
}
