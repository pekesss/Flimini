/**
 * Release & download configuration for Flimini website.
 * Replace `windowsInstallerUrl` with the final GitHub Release / R2 / OSS link
 * once the Windows installer (.exe / .msi) is packaged.
 */
export const RELEASE_CONFIG = {
  version: "0.1.0",
  releaseDate: "2026",
  windows: {
    fileName: "Flimini_0.1.0_x64-setup.exe",
    requirementsZh: "Windows 10 / 11 (64-bit)",
    requirementsEn: "Windows 10 / 11 (64-bit)",
    sizeLabel: "~18 MB",
    /** Leave empty until the installer binary is uploaded; when set, clicking Download triggers direct download. */
    downloadUrl: "",
  },
  macos: {
    requirementsZh: "macOS 13+ (Apple Silicon / Intel)",
    requirementsEn: "macOS 13+ (Apple Silicon / Intel)",
    status: "upcoming" as const,
  },
  contactEmail: "hello@flimini.app",
};
