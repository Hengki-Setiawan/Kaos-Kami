const ORDER_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

// Nomor order KK-YYYYMMDD-XXXXXX — tanggal WITA + 6 char CSPRNG (~1 miliar kombinasi/hari)
// untuk mencegah birthday collision di beban ratusan–ribuan order/hari.
export function nextOrderNumber(): string {
  const dateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Makassar",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date())
    .replace(/-/g, "");

  const bytes = new Uint8Array(6);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let suffix = "";
  for (let i = 0; i < bytes.length; i++) {
    suffix += ORDER_ALPHABET[bytes[i]! % ORDER_ALPHABET.length];
  }
  return `KK-${dateStr}-${suffix}`;
}
