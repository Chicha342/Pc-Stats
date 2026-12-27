/** The macOS build (WKWebView says "Macintosh"). */
export const isMac: boolean = typeof navigator !== "undefined" && navigator.userAgent.includes("Macintosh");

/** An address of one of the app's own protocols: WebView2 and WKWebView spell them differently. */
export const assetUrl = (scheme: "appicon" | "cover" | "bg", path: number, mac: boolean = isMac): string =>
  mac ? `${scheme}://localhost/${path}` : `http://${scheme}.localhost/${path}`;
