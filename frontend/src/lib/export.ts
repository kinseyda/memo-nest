import Session from "supertokens-web-js/recipe/session";
import {
	exportArchiveName,
	type ExportFormat,
	type ExportScope,
} from "@shared/export";
import { fetchWithTimeout, getBackendUrl } from "./auth";
import { isNative } from "./platform";
import { syncEngine } from "./sync";

// Where an export ended up, so the caller can say so in words the platform
// makes sense: a browser download the user picks a place for, or a file already
// written to the device.
export type ExportResult =
	| { status: "downloaded"; fileName: string }
	| { status: "saved"; path: string };

// The export lives on the server, which builds it from its own store. A native
// build keeps a local copy that may hold edits the server has not seen, so it
// converges first (a no-op on the web, which has no local store) — otherwise the
// archive would silently miss the user's most recent entries.
async function fetchArchive(
	format: ExportFormat,
	scope: ExportScope,
): Promise<Blob> {
	await syncEngine.syncIfStale();
	const query = new URLSearchParams({ format, scope });
	const res = await fetchWithTimeout(`${getBackendUrl()}/export?${query}`, {
		headers: { Authorization: `Bearer ${await Session.getAccessToken()}` },
	});
	if (!res.ok) {
		const detail = (await res.json().catch(() => null)) as {
			error?: string;
		} | null;
		throw new Error(detail?.error ?? "Could not export your data.");
	}
	return res.blob();
}

// A browser download is an object URL plus a synthetic click. The URL is revoked
// on the next tick: revoking it synchronously can cancel the download before the
// browser has read the blob.
function downloadInBrowser(blob: Blob, fileName: string): void {
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = fileName;
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	setTimeout(() => URL.revokeObjectURL(url), 0);
}

// The webview has no download UI, so the archive is written to the device's
// documents directory as a file the user can reach from a file manager or the
// Files app. The filesystem plugin is imported here so the web bundle never
// carries it.
async function saveOnDevice(blob: Blob, fileName: string): Promise<string> {
	const { Directory, Filesystem } = await import("@capacitor/filesystem");
	// The plugin takes base64 rather than bytes, and String.fromCharCode is
	// applied in chunks so a large archive cannot overflow its argument list.
	const bytes = new Uint8Array(await blob.arrayBuffer());
	const CHUNK = 0x8000;
	let binary = "";
	for (let index = 0; index < bytes.length; index += CHUNK) {
		binary += String.fromCharCode(...bytes.subarray(index, index + CHUNK));
	}
	// Omitting encoding is how the plugin is told the data is binary: it then
	// decodes the base64 and writes the raw bytes. Naming an encoding would make
	// it write this string as text instead.
	await Filesystem.writeFile({
		path: fileName,
		data: btoa(binary),
		directory: Directory.Documents,
	});
	return fileName;
}

/**
 * Exports the signed-in user's data set in the chosen scope and hands it to
 * them in whatever way the platform allows. Rejects with a message fit to show
 * the user.
 */
export async function exportData(
	format: ExportFormat,
	scope: ExportScope = "full",
): Promise<ExportResult> {
	const blob = await fetchArchive(format, scope);
	const fileName = exportArchiveName(new Date(), scope);
	if (!isNative()) {
		downloadInBrowser(blob, fileName);
		return { status: "downloaded", fileName };
	}
	const path = await saveOnDevice(blob, fileName);
	return { status: "saved", path };
}
