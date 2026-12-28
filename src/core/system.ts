/** Whether this is PDFBrick's Linux app: the desktop side says so before the page loads (main.rs), as it does for the
 *  Store copy. A browser on Linux is not it, and neither is a phone. */
export const onLinux = () => !!(globalThis as { __PDFBRICK_LINUX__?: boolean }).__PDFBRICK_LINUX__;
