// UUID v4 generator. Uses crypto.getRandomValues, which browsers expose in
// every context, including plain HTTP on a LAN address, unlike
// crypto.randomUUID which is limited to secure contexts.
export function randomUUID(): string {
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	// RFC 4122: set the version nibble to 4 and the variant bits to 10xx.
	bytes[6] = (bytes[6] & 0x0f) | 0x40;
	bytes[8] = (bytes[8] & 0x3f) | 0x80;
	const hex = Array.from(bytes, (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
	return [
		hex.slice(0, 8),
		hex.slice(8, 12),
		hex.slice(12, 16),
		hex.slice(16, 20),
		hex.slice(20),
	].join("-");
}
