/** Whether this is PDFBrick's Linux app: the desktop side says so before the page loads (main.rs), as it does for the
 *  Store copy. A browser on Linux is not it, and neither is a phone. */
export const onLinux = () => !!(globalThis as { __PDFBRICK_LINUX__?: unknown }).__PDFBRICK_LINUX__;
/** What the desktop side says of the Linux it runs on: the system's own name, the processor, the desktop, and whether
 *  PDFBrick is the AppImage (else the installed package). What it does not know is not there. */
export interface LinuxFacts { system?: string; arch?: 'x64' | 'arm64'; desktop?: string; image?: boolean }
export function linuxFacts(): LinuxFacts {
  const f = (globalThis as { __PDFBRICK_LINUX__?: unknown }).__PDFBRICK_LINUX__;
  return f && typeof f === 'object' ? f : {};
}
